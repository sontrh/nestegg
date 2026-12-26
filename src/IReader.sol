// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

/// @notice What an offer to swap USDT into ZEC comes to.
struct Terms {
    address deposit; // where the USDT has to go. Every offer has its own address
    uint256 amountIn; // USDT, 18 decimals
    uint256 amountOut; // ZEC, 8 decimals
    uint256 worth; // what comes out, in hundredths of a percent of what goes in
    uint256 price; // the same, before the fee of the Zcash network, which is as high for a small egg as for a big one
    uint256 made; // when the offer was signed
    uint256 refund; // when the USDT comes back, if the swap has not worked by then
}

/// @title Reads the offers of one swap service
interface IReader {
    /// @notice Reverts unless the service has signed this offer: ZEC to the address `zec`, refunds to `refundTo`.
    function read(bytes calldata offer, string calldata zec, address refundTo) external view returns (Terms memory);
}
