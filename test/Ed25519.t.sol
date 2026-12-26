// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Test} from "forge-std/Test.sol";
import {Ed25519} from "src/lib/Ed25519.sol";

contract Ed25519Test is Test {
    uint256 private constant P = 0x7fffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffed;
    uint256 private constant L = 0x1000000000000000000000000000000014def9dea2f79cd65812631a5cf5d3ed;
    bytes32 private constant B = 0x5866666666666666666666666666666666666666666666666666666666666666;
    bytes32 private constant KEY = 0xd75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a;
    bytes32 private constant R = 0xe5564300c360ac729086e2cc806e828a84877f1eb8e5d974d873e06522490155;
    bytes32 private constant S = 0x5fb8821590a33bacc61e39701cf9b46bd25bf5f0595bbe24655141438e7a100b;

    /// The first example of RFC 8032, 7.1.
    function test_rfc() public {
        uint256 before = gasleft();
        assertTrue(Ed25519.verify(KEY, R, S, ""));
        emit log_named_uint("gas for one signature", before - gasleft());
        assertFalse(Ed25519.verify(KEY, R, S, "x"));
        assertFalse(Ed25519.verify(KEY ^ bytes32(uint256(1) << 200), R, S, ""));
        assertFalse(Ed25519.verify(KEY, R ^ bytes32(uint256(1)), S, ""));
        assertFalse(Ed25519.verify(KEY, R, S ^ bytes32(uint256(1) << 100), ""));
    }

    /// Google's Wycheproof collection, made to break such code, and a hundred signatures by Node.
    function test_wycheproofAndNode() public view {
        string memory json = vm.readFile("test/fixtures/signatures.json");
        bytes32[] memory keys = vm.parseJsonBytes32Array(json, ".key");
        bytes32[] memory rs = vm.parseJsonBytes32Array(json, ".r");
        bytes32[] memory ss = vm.parseJsonBytes32Array(json, ".s");
        bytes[] memory messages = vm.parseJsonBytesArray(json, ".message");
        bool[] memory good = vm.parseJsonBoolArray(json, ".good");
        assertGt(keys.length, 230);
        for (uint256 i; i < keys.length; ++i) {
            assertEq(Ed25519.verify(keys[i], rs[i], ss[i], messages[i]), good[i], vm.toString(i));
        }
    }

    /// Texts that end just before, at and just after the end of a block.
    function test_sha512() public view {
        string memory json = vm.readFile("test/fixtures/signatures.json");
        bytes[] memory texts = vm.parseJsonBytesArray(json, ".texts");
        bytes[] memory hashes = vm.parseJsonBytesArray(json, ".hashes");
        for (uint256 i; i < texts.length; ++i) {
            (uint256 left, uint256 right) = Ed25519.sha512(texts[i]);
            assertEq(abi.encode(left, right), hashes[i], vm.toString(texts[i].length));
        }
    }

    /// About every other number is the y of a point. Which of the first 256 are was worked out in Python.
    function test_points() public view {
        uint256 known = 0xddc4f50836761b4b88b5586700e1ac2b839190720ef0684af7d91dab7fadc67b;
        for (uint256 y; y < 256; ++y) {
            (bool found, uint256 x, uint256 same) = Ed25519._point(bytes32(y << 248));
            assertEq(found, known >> y & 1 == 1, vm.toString(y));
            if (!found) continue;
            assertEq(same, y);
            assertEq(x & 1, 0);
            (, uint256 other,) = Ed25519._point(bytes32(y << 248 | 0x80));
            assertEq(other, P - x);
        }
        for (uint256 i; i < 19; ++i) {
            (bool found,,) = Ed25519._point(bytes32((0xed + i) << 248 | type(uint256).max >> 8 ^ 0x80)); // P + i
            assertFalse(found);
        }
    }

    /// Only one signature in 2^127 has a scalar of full length, so none of the others tests it. (L - 1)·B is -B.
    function test_longestScalars() public view {
        bytes32 minusB = B ^ bytes32(uint256(0x80));
        (, uint256 x, uint256 y) = Ed25519._point(B);
        assertEq(Ed25519._encode(Ed25519._table(L - 1, 0, x, y)), minusB);
        assertEq(Ed25519._encode(Ed25519._table(0, L - 1, x, y)), minusB);
        assertEq(Ed25519._encode(Ed25519._table(L, L, x, y)), bytes32(uint256(1) << 248)); // zero
    }

    /// The point zero as a key: then S = 1 and R = B is a signature for anything. It can be written in four ways.
    function test_zeroIsNoKey() public view {
        bytes32[4] memory zero = [
            bytes32(0x0100000000000000000000000000000000000000000000000000000000000000),
            0x0100000000000000000000000000000000000000000000000000000000000080,
            0xeeffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff7f,
            0xeeffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff
        ];
        for (uint256 i; i < 4; ++i) {
            assertFalse(Ed25519.verify(zero[i], B, bytes32(uint256(1) << 248), "anything"));
        }
    }

    /// The same signature with S + L would pass a careless check.
    function test_onlyOneSignaturePerMessage() public view {
        uint256 s;
        for (uint256 i; i < 32; ++i) {
            s |= uint256(uint8(S[i])) << (8 * i);
        }
        bytes memory bigger = new bytes(32);
        for (uint256 i; i < 32; ++i) {
            bigger[i] = bytes1(uint8((s + L) >> (8 * i)));
        }
        assertFalse(Ed25519.verify(KEY, R, bytes32(bigger), ""));
    }
}
