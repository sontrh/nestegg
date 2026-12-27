// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {Test} from "forge-std/Test.sol";
import {IReader, Terms} from "src/IReader.sol";
import {Nest} from "src/Nest.sol";
import {Nests} from "src/Nests.sol";

contract PlayMoney is ERC20("Play money", "PLAY") {
    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }
}

/// @dev Takes the terms as they come. The real reader has its own tests.
contract Gullible is IReader {
    function read(bytes calldata offer, string calldata, address) external pure returns (Terms memory) {
        return abi.decode(offer, (Terms));
    }
}

/// @notice What the tests share: play money at the address of USDT, a nest, and offers.
abstract contract Coop is Test {
    PlayMoney internal constant USDT = PlayMoney(0x55d398326f99059fF775485246999027B3197955);
    string internal constant ZEC = "u1somewhere";
    address internal owner = makeAddr("owner");
    address internal payer = makeAddr("payer");
    address internal stranger = makeAddr("stranger");

    IReader internal reader;
    Nests internal nests;
    Nest internal nest;
    uint160 private _serial = 0xd0000000;

    function setUp() public virtual {
        vm.warp(1_800_000_000);
        vm.etch(address(USDT), address(new PlayMoney()).code);
        reader = _reader();
        nests = new Nests(reader, USDT);
        nest = nests.split(owner, 1000, _zec());
    }

    function _reader() internal virtual returns (IReader) {
        return new Gullible();
    }

    function _zec() internal view virtual returns (string memory) {
        return ZEC;
    }

    function _pay(uint256 amount) internal {
        USDT.mint(address(nest), amount);
    }

    /// An egg of this size that strangers can hatch at once, at any price above 97%.
    function _egg(uint256 amount) internal {
        _pay(amount * 10);
        nest.split();
        skip(50 minutes);
    }

    function _terms(uint256 amount) internal returns (Terms memory) {
        return Terms({
            deposit: address(++_serial),
            amountIn: amount,
            amountOut: amount / 1e10 / 800,
            worth: 9820,
            price: 9940,
            made: _now(),
            refund: _now() + 2 hours
        });
    }

    function _hatch(address by, Terms memory terms) internal {
        vm.prank(by);
        nest.hatch(abi.encode(terms));
    }

    function _refused(address by, Terms memory terms, bytes memory why) internal {
        vm.prank(by);
        vm.expectRevert(why);
        nest.hatch(abi.encode(terms));
    }

    function _refused(address by, Terms memory terms, bytes4 why) internal {
        _refused(by, terms, abi.encodePacked(why));
    }

    function _now() internal view returns (uint256) {
        return vm.getBlockTimestamp();
    }
}
