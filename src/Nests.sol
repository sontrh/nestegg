// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Clones} from "@openzeppelin/contracts/proxy/Clones.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IReader} from "./IReader.sol";
import {INests, Nest} from "./Nest.sol";

/// @title Where nests come from
/// @notice The address of a nest follows from its owner, the share to put aside and the Zcash address. So it can be
///         given to whoever pays before the nest exists. No owner, no fee.
contract Nests is INests {
    /// @notice Who reads offers for new nests. The owner of a nest can choose another reader for it.
    IReader public immutable reader;

    address private immutable _model;
    address[] private _all;
    mapping(address => bool) public isNest;
    /// @notice Which nest has paid to an address of the swap service. Such an address is good for one swap only, and two
    ///         nests of one owner could be brought the same offer.
    mapping(address deposit => address nest) public claimedBy;

    event Built(address indexed owner, address nest);

    error BadSettings();
    error NoNest();
    error UsedOffer();

    constructor(IReader reader_, IERC20 usdt) {
        reader = reader_;
        _model = address(new Nest(usdt));
    }

    function addressOf(address owner, uint16 share, string calldata zec) public view returns (address) {
        // Money sent to a nest that cannot be made would be lost.
        if (owner == address(0) || share > 10_000 || bytes(zec).length == 0) revert BadSettings();
        return Clones.predictDeterministicAddress(_model, keccak256(abi.encode(owner, share, zec)));
    }

    /// @notice Make the nest if there is none yet, and split what has arrived. Anybody can.
    function split(address owner, uint16 share, string calldata zec) external returns (Nest nest) {
        nest = Nest(payable(addressOf(owner, share, zec)));
        if (address(nest).code.length == 0) {
            Clones.cloneDeterministic(_model, keccak256(abi.encode(owner, share, zec)));
            nest.settle(owner, share, zec, reader);
            _all.push(address(nest));
            isNest[address(nest)] = true;
            emit Built(owner, address(nest));
        }
        nest.split();
    }

    /// @inheritdoc INests
    function claim(address deposit) external {
        if (!isNest[msg.sender]) revert NoNest();
        if (claimedBy[deposit] != address(0)) revert UsedOffer();
        claimedBy[deposit] = msg.sender;
    }

    function count() external view returns (uint256) {
        return _all.length;
    }

    /// @notice Nests in the order they were made, for those who look after them.
    function list(uint256 from, uint256 to) external view returns (address[] memory some) {
        some = new address[](to - from);
        for (uint256 i = from; i < to; ++i) {
            some[i - from] = _all[i];
        }
    }
}
