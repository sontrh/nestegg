// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Address} from "@openzeppelin/contracts/utils/Address.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {IReader, Terms} from "./IReader.sol";

/// @notice What a nest asks of the contract that it comes from.
interface INests {
    /// @notice Reverts if any nest has paid to this address before.
    function claim(address deposit) external;
}

/// @title An address for your pay on BNB Chain that puts a part of it aside, in ZEC
/// @notice Whatever USDT arrives here is split. The owner's part goes home at once; the rest is the egg. When the egg is
///         big enough it hatches: it is swapped into native ZEC, at the owner's own Zcash address.
///
///         Anybody can split and anybody can hatch, so the owner need not be there. A stranger who hatches brings an
///         offer signed by the swap service. The nest pays only if that offer sends the ZEC to the owner's address, and
///         at a fair price.
contract Nest {
    using SafeERC20 for IERC20;

    struct Hatch {
        address deposit; // the swap service's address for this one swap. Ask the service about it to see what became of it
        uint40 time;
        uint256 amountIn; // USDT, 18 decimals
        uint256 amountOut; // ZEC, 8 decimals
    }

    /// @notice Smaller eggs wait. The fee of the Zcash network would eat too much of them.
    uint256 public constant SMALLEST = 5 ether;
    /// @notice What strangers can hatch in a day. If the key of the swap service is stolen one day, a thief gets no more.
    uint256 public constant LARGEST = 1000 ether;
    uint256 private constant ALL = 10_000;

    /// @notice The contract that all nests come from.
    INests public immutable nests = INests(msg.sender);
    /// @notice USDT. On the test network it is play money.
    IERC20 public immutable usdt;

    /// @notice Whose nest this is. Nobody else can take the egg out or change anything below.
    address public owner;
    /// @notice Where the owner's part goes, and the refund if a swap fails.
    address public home;
    /// @notice The part to put aside, in hundredths of a percent.
    uint16 public share;
    /// @notice Who reads the offers of the swap service.
    IReader public reader;
    /// @notice The owner's Zcash address.
    string public zec;

    /// @notice USDT put aside, and not hatched yet.
    uint256 public egg;
    /// @notice From when on strangers can hatch the egg. Zero: it is too small.
    uint256 public warm;
    /// @notice All the USDT that has ever been split.
    uint256 public arrived;

    Hatch[] private _hatches;

    event Changed(address home, uint16 share, string zec, IReader reader);
    event Split(uint256 amount, uint256 saved);
    event Hatched(address indexed deposit, uint256 amountIn, uint256 amountOut);
    event Taken(uint256 amount);

    error NotYours();
    error BadSettings();
    error TooSoon();
    error WrongAmount();
    error WrongTime();
    error BadPrice(uint256 price, uint256 least);

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotYours();
        _;
    }

    constructor(IERC20 usdt_) {
        usdt = usdt_;
    }

    /// @notice The first thing that happens to a nest, in the transaction that makes it.
    function settle(address owner_, uint16 share_, string calldata zec_, IReader reader_) external {
        if (msg.sender != address(nests) || owner != address(0)) revert NotYours();
        owner = owner_;
        _change(owner_, share_, zec_, reader_);
    }

    receive() external payable {}

    // ── anybody ──

    /// @notice Split what has arrived.
    function split() public {
        uint256 amount = usdt.balanceOf(address(this)) - egg;
        if (amount == 0) return;
        uint256 saved = amount * share / ALL;
        arrived += amount;
        _keep(egg + saved);
        emit Split(amount, saved);
        usdt.safeTransfer(home, amount - saved);
    }

    /// @notice Swap the egg into ZEC.
    /// @param offer fresh, and made for this nest: to the owner's Zcash address, with refunds to their home
    function hatch(bytes calldata offer) external {
        Terms memory terms = reader.read(offer, zec, home);
        if (msg.sender != owner) _checkStranger(terms);
        // Prices move, so an offer is good for a while only. A refund comes within a day, but not before the swap had a
        // chance.
        if (block.timestamp > terms.made + 20 minutes) revert WrongTime();
        if (terms.refund < block.timestamp + 30 minutes || terms.refund > block.timestamp + 1 days) revert WrongTime();
        if (terms.amountIn > egg) revert WrongAmount();

        _hatches.push(Hatch(terms.deposit, uint40(block.timestamp), terms.amountIn, terms.amountOut));
        warm = 0;
        _keep(egg - terms.amountIn);
        emit Hatched(terms.deposit, terms.amountIn, terms.amountOut);
        nests.claim(terms.deposit);
        usdt.safeTransfer(terms.deposit, terms.amountIn);
    }

    /// @notice Send home whatever else has ended up here: another token, or BNB (zero).
    function forward(address token) external {
        if (token == address(usdt)) split();
        else if (token == address(0)) Address.sendValue(payable(home), address(this).balance);
        else IERC20(token).safeTransfer(home, IERC20(token).balanceOf(address(this)));
    }

    // ── the owner ──

    function change(address home_, uint16 share_, string calldata zec_, IReader reader_) external onlyOwner {
        split(); // what is here already is split the old way
        _change(home_, share_, zec_, reader_);
    }

    /// @notice Take USDT out of the egg.
    function take(uint256 amount) external onlyOwner {
        _keep(egg - amount);
        emit Taken(amount);
        usdt.safeTransfer(home, amount);
    }

    // ── views ──

    /// @notice The price that a stranger's offer has to reach: 99.5% at first, and half a percent less every ten
    ///         minutes, down to 97%. So the best offer gets there first, and one with a hidden fee comes too late.
    function leastPrice() public view returns (uint256) {
        return 9950 - 50 * Math.min(Math.saturatingSub(block.timestamp, warm) / 10 minutes, 5);
    }

    function hatches() external view returns (Hatch[] memory) {
        return _hatches;
    }

    // ── inside ──

    function _checkStranger(Terms memory terms) private view {
        if (warm == 0 || block.timestamp < warm) revert TooSoon();
        // The egg may have grown since the offer was made. But it is not hatched crumb by crumb.
        uint256 most = Math.min(egg, LARGEST);
        if (terms.amountIn > most || terms.amountIn < most * 9 / 10) revert WrongAmount();
        if (terms.price < leastPrice()) revert BadPrice(terms.price, leastPrice());
        if (terms.worth < 9000) revert BadPrice(terms.worth, 9000);
    }

    function _keep(uint256 amount) private {
        egg = amount;
        if (amount < SMALLEST) {
            warm = 0;
        } else if (warm == 0) {
            uint256 count = _hatches.length;
            warm = count == 0 ? block.timestamp : Math.max(block.timestamp, _hatches[count - 1].time + 1 days);
        }
    }

    function _change(address home_, uint16 share_, string calldata zec_, IReader reader_) private {
        if (home_ == address(0) || home_ == address(this) || share_ > ALL || bytes(zec_).length == 0) {
            revert BadSettings();
        }
        (home, share, zec, reader) = (home_, share_, zec_, reader_);
        emit Changed(home_, share_, zec_, reader_);
    }
}
