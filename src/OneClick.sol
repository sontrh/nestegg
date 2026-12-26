// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Strings} from "@openzeppelin/contracts/utils/Strings.sol";
import {IReader, Terms} from "./IReader.sol";
import {Ed25519} from "./lib/Ed25519.sol";

/// @notice Everything in a quote of 1Click's that a contract does not know beforehand.
struct Offer {
    uint256 amountIn;
    string amountInFormatted;
    string amountInUsd;
    uint256 amountOut;
    string amountOutFormatted;
    string amountOutUsd;
    string deadline;
    address depositAddress;
    uint256 minAmountOut;
    string refundFee;
    uint256 timeEstimate;
    string timeWhenInactive;
    string timestamp;
    string withdrawFee;
    bytes32 r;
    bytes32 s;
}

/// @title Reads the quotes of 1Click, the swap service of NEAR Intents, inside a contract
/// @notice 1Click signs a quote as a text: JSON, with the keys in alphabetical order. We do not take that text apart. We
///         write it ourselves, with the recipient and the terms that we want, and see whether the signature fits.
/// @dev The signature is ed25519(base58(sha256(text))). See buildSignedQuoteRequest and buildSignedQuote in 1Click's own
///      SDK, one-click-sdk-typescript. appFees, a fee for whoever asked for the quote, is not in the text, so an offer
///      can carry one that we do not see. It shows in the price.
contract OneClick is IReader {
    using Strings for uint256;
    using Strings for address;

    /// @notice The key that 1Click signs with.
    bytes32 public immutable key;

    error BadText();
    error NotSigned();

    constructor(bytes32 key_) {
        key = key_;
    }

    /// @inheritdoc IReader
    function read(bytes calldata offer, string calldata zec, address refundTo) external view returns (Terms memory) {
        Offer memory o = abi.decode(offer, (Offer));
        bytes32 hash = sha256(bytes(text(o, zec, refundTo)));
        if (!Ed25519.verify(key, o.r, o.s, _base58(hash))) revert NotSigned();

        uint256 paid = _millionths(o.amountInUsd);
        uint256 worth = paid == 0 ? 0 : _millionths(o.amountOutUsd) * 10_000 / paid;
        uint256 beforeFee = o.amountOut + _millionths(o.withdrawFee) / 1e6;
        return Terms({
            deposit: o.depositAddress,
            amountIn: o.amountIn,
            amountOut: o.amountOut,
            worth: worth,
            price: worth * beforeFee / o.amountOut,
            made: _time(o.timestamp),
            // 1Click watches an address for three days longer than it was asked to.
            refund: _time(o.deadline) - 3 days
        });
    }

    /// @notice What 1Click has signed, if the offer is real.
    function text(Offer memory o, string memory zec, address refundTo) public pure returns (string memory) {
        return string.concat(_amounts(o), _route(o, zec), _terms(o, refundTo));
    }

    // ── the text ──

    function _amounts(Offer memory o) private pure returns (string memory) {
        string memory amount = o.amountIn.toString();
        string memory start = string.concat('{"amount":"', amount, '","amountIn":"', amount);
        return string.concat(
            string.concat(start, _next("amountInFormatted", o.amountInFormatted), _next("amountInUsd", o.amountInUsd)),
            _next("amountOut", o.amountOut.toString()),
            _next("amountOutFormatted", o.amountOutFormatted),
            _next("amountOutUsd", o.amountOutUsd),
            _next("deadline", o.deadline)
        );
    }

    function _route(Offer memory o, string memory zec) private pure returns (string memory) {
        return string.concat(
            '","depositAddress":"',
            o.depositAddress.toChecksumHexString(),
            '","depositType":"ORIGIN_CHAIN","destinationAsset":"nep141:zec.omft.near","dry":false,"minAmountIn":"',
            string.concat(o.amountIn.toString(), _next("minAmountOut", o.minAmountOut.toString())),
            '","originAsset":"nep141:bnb-0x55d398326f99059ff775485246999027b3197955.omdep.near","recipient":"',
            zec,
            '","recipientType":"DESTINATION_CHAIN'
        );
    }

    function _terms(Offer memory o, address refundTo) private pure returns (string memory) {
        return string.concat(
            _next("refundFee", o.refundFee),
            '","refundTo":"',
            refundTo.toHexString(),
            '","refundType":"ORIGIN_CHAIN","slippageTolerance":100,"swapType":"EXACT_INPUT","timeEstimate":',
            o.timeEstimate.toString(),
            string.concat(',"timeWhenInactive":"', _plain(o.timeWhenInactive), _next("timestamp", o.timestamp)),
            string.concat(_next("withdrawFee", o.withdrawFee), '"}')
        );
    }

    /// @dev Ends one value and writes the next, unless it is empty: 1Click leaves out a fee that it does not have.
    function _next(string memory name, string memory value) private pure returns (string memory) {
        return bytes(value).length == 0 ? "" : string.concat('","', name, '":"', _plain(value));
    }

    /// @dev Numbers and times only. With a quote mark in here, whoever brings the offer could write terms of their own.
    function _plain(string memory value) private pure returns (string memory) {
        bytes memory raw = bytes(value);
        for (uint256 i; i < raw.length; ++i) {
            bytes1 c = raw[i];
            // 0 to 9 and the colon stand next to each other
            if ((c < "0" || c > ":") && c != "." && c != "-" && c != "T" && c != "Z") revert BadText();
        }
        return value;
    }

    // ── numbers ──

    /// @dev "19.603984857600" in millionths. Digits beyond the sixth do not count.
    function _millionths(string memory value) internal pure returns (uint256 out) {
        bytes memory raw = bytes(value);
        uint256 left = type(uint256).max; // digits still wanted behind the point; before it, any number
        for (uint256 i; i < raw.length && left != 0; ++i) {
            if (raw[i] == "." && left > 6) {
                left = 6;
            } else {
                out = out * 10 + _digit(raw[i]);
                if (left <= 6) --left;
            }
        }
        out *= 10 ** (left > 6 ? 6 : left);
    }

    /// @dev "2026-12-26T15:12:53.989Z" in seconds since 1970.
    function _time(string memory value) internal pure returns (uint256) {
        bytes memory c = bytes(value);
        if (c.length != 24) revert BadText();
        (uint256 year, uint256 month) = (_two(c, 0) * 100 + _two(c, 2), _two(c, 5));
        // Years that begin in March, so that a leap day is the last day of its year.
        if (month < 3) (year, month) = (year - 1, month + 12);
        uint256 day = year * 365 + year / 4 - year / 100 + year / 400 + (153 * month - 457) / 5 + _two(c, 8) - 719_469;
        return day * 1 days + _two(c, 11) * 1 hours + _two(c, 14) * 1 minutes + _two(c, 17);
    }

    function _two(bytes memory c, uint256 at) private pure returns (uint256) {
        return _digit(c[at]) * 10 + _digit(c[at + 1]);
    }

    function _digit(bytes1 c) private pure returns (uint256) {
        if (c < "0" || c > "9") revert BadText();
        return uint8(c) - 48;
    }

    function _base58(bytes32 hash) internal pure returns (bytes memory out) {
        bytes memory letters = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
        bytes memory reversed = new bytes(44);
        uint256 length;
        for (uint256 value = uint256(hash); value != 0; value /= 58) {
            reversed[length++] = letters[value % 58];
        }
        // A zero byte in front is a "1".
        for (uint256 i; i < 32 && hash[i] == 0; ++i) {
            reversed[length++] = "1";
        }
        out = new bytes(length);
        for (uint256 i; i < length; ++i) {
            out[i] = reversed[length - 1 - i];
        }
    }
}
