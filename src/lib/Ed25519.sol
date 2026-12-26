// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

/// @title Ed25519 signatures, checked by a contract
/// @notice Written from RFC 8032 and FIPS 180-4. BNB Chain and Ethereum have no precompile for this kind of signature,
///         and many services outside the EVM family sign with it. One check costs about 250,000 gas.
/// @dev A signature (R, S) is good if S·B - k·A, written down as 32 bytes, is R: the strict check without a cofactor.
///      Points are (X : Y : Z : T) with x = X/Z, y = Y/Z, xy = T/Z. The formulas are those of Hisil, Wong, Carter and
///      Dawson for a = -1, and hold for all points, so there are no special cases.
library Ed25519 {
    uint256 private constant P = 0x7fffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffed;
    /// @dev The number of points that B makes.
    uint256 private constant L = 0x1000000000000000000000000000000014def9dea2f79cd65812631a5cf5d3ed;
    uint256 private constant D = 0x52036cee2b6ffe738cc740797779e89800700a4d4141d8ab75eb4dca135978a3;
    uint256 private constant TWICE_D = 0x2406d9dc56dffce7198e80f2eef3d13000e0149a8283b156ebd69b9426b2f159;
    uint256 private constant ROOT_OF_MINUS_ONE = 0x2b8324804fc1df0b2b4d00993dfbd7a72f431806ad2fe478c4ee1b274a0ea0b0;
    /// @dev Points of order 8 have this y, or its negative.
    uint256 private constant Y_OF_8 = 0x05fc536d880238b13933c6d305acdfd5f098eff289f4c345b027b2c28f95e826;
    /// @dev The point B that every key is a multiple of, as y - x, y + x and 2dxy.
    uint256 private constant B_MINUS = 0x44fd2f9298f81267a5c18434688f8a09fd399f05d140beb39d103905d740913e;
    uint256 private constant B_PLUS = 0x07cf9d3a33d4ba65270b4898643d42c2cf932dc6fb8c0e192fbc93c6f58c3b85;
    uint256 private constant B_T = 0x6f117b689f0c65a85a1b7dcbdd43598c26d9e823ccaac49eabc91205877aaa68;

    function verify(bytes32 key, bytes32 r, bytes32 s, bytes memory message) internal view returns (bool) {
        uint256 scalar = _reverse(uint256(s));
        if (scalar >= L) return false; // or there would be two signatures for one message
        (bool found, uint256 x, uint256 y) = _point(key);
        if (!found) return false;
        // A key of order 1, 2, 4 or 8 is no key: anybody can sign for it. (These include both that have x = 0.)
        if (y < 2 || y == P - 1 || y == Y_OF_8 || y == P - Y_OF_8) return false;
        (uint256 low, uint256 high) = sha512(bytes.concat(r, key, message));
        // The hash is a number of 512 bits whose lowest byte comes first.
        uint256 k = addmod(mulmod(_reverse(high), type(uint256).max % L + 1, L), _reverse(low), L);
        return _encode(_table(scalar, k, P - x, y)) == r;
    }

    // ── points ──

    /// @dev Four rows of four words. Row 0 holds the two scalars; the others are what to add when the bits of both
    ///      scalars say 01, 10 or 11: B, N, B + N. A point to add is written as Y - X, Y + X, 2dT and 2Z.
    function _table(uint256 s, uint256 k, uint256 x, uint256 y) internal pure returns (uint256[16] memory t) {
        (t[0], t[1]) = (s, k);
        (t[4], t[5], t[6], t[7]) = (B_MINUS, B_PLUS, B_T, 2);
        uint256 xy = mulmod(x, y, P);
        (t[8], t[9], t[10], t[11]) = (addmod(y, P - x, P), addmod(y, x, P), mulmod(xy, TWICE_D, P), 2);
        uint256 a = mulmod(t[8], B_MINUS, P);
        uint256 b = mulmod(t[9], B_PLUS, P);
        uint256 c = mulmod(xy, B_T, P);
        (uint256 e, uint256 f, uint256 g, uint256 h) = (b + P - a, 2 + P - c, 2 + c, b + a);
        (x, y) = (mulmod(e, f, P), mulmod(g, h, P));
        (t[12], t[13]) = (addmod(y, P - x, P), addmod(y, x, P));
        (t[14], t[15]) = (mulmod(mulmod(e, h, P), TWICE_D, P), mulmod(2, mulmod(f, g, P), P));
    }

    /// @dev s·B + k·N, bit by bit, both at once. Then as 32 bytes: y, with the lowest bit of x on top.
    function _encode(uint256[16] memory table) internal view returns (bytes32) {
        (uint256 x, uint256 y, uint256 z) = (0, 1, 1);
        // Everything here is below 2p, so sums fit into a word and are only reduced by the next product.
        assembly ("memory-safe") {
            for { let i := 253 } i {} {
                i := sub(i, 1)
                // double
                let a := mulmod(x, x, P)
                let b := mulmod(y, y, P)
                let e := mulmod(add(x, x), y, P)
                let g := addmod(b, sub(P, a), P)
                let f := add(mulmod(add(z, z), z, P), sub(P, g))
                let h := add(a, b)
                x := mulmod(e, f, P)
                y := mulmod(g, h, P)
                z := mulmod(f, g, P)
                // add
                let q := or(and(shr(i, mload(table)), 1), shl(1, and(shr(i, mload(add(table, 32))), 1)))
                if q {
                    q := add(table, shl(7, q))
                    a := mulmod(add(y, sub(P, x)), mload(q), P)
                    b := mulmod(add(y, x), mload(add(q, 32)), P)
                    let c := mulmod(mulmod(e, h, P), mload(add(q, 64)), P)
                    let d := mulmod(z, mload(add(q, 96)), P)
                    e := add(b, sub(P, a))
                    f := add(d, sub(P, c))
                    g := add(d, c)
                    h := add(b, a)
                    x := mulmod(e, f, P)
                    y := mulmod(g, h, P)
                    z := mulmod(f, g, P)
                }
            }
        }
        z = _power(z, P - 2); // 1/z
        return bytes32(_reverse(mulmod(y, z, P) | mulmod(x, z, P) << 255));
    }

    /// @dev The point that 32 bytes stand for. RFC 8032, 5.1.3, but for its rule about x = 0: `verify` refuses that anyway.
    function _point(bytes32 encoded) internal view returns (bool found, uint256 x, uint256 y) {
        y = _reverse(uint256(encoded));
        uint256 odd = y >> 255;
        y &= type(uint256).max >> 1;
        if (y >= P) return (false, 0, 0);
        uint256 yy = mulmod(y, y, P);
        (uint256 u, uint256 v) = (addmod(yy, P - 1, P), addmod(mulmod(D, yy, P), 1, P));
        // x = √(u/v) = u·v³·(u·v⁷)^((p - 5)/8), perhaps times √-1
        uint256 uv3 = mulmod(u, mulmod(v, mulmod(v, v, P), P), P);
        uint256 v4 = mulmod(mulmod(v, v, P), mulmod(v, v, P), P);
        x = mulmod(uv3, _power(mulmod(uv3, v4, P), (P - 5) / 8), P);
        uint256 square = mulmod(v, mulmod(x, x, P), P);
        if (square != u) {
            if (square != (u == 0 ? 0 : P - u)) return (false, 0, 0);
            x = mulmod(x, ROOT_OF_MINUS_ONE, P);
        }
        if (x & 1 != odd) x = P - x;
        return (true, x, y);
    }

    function _power(uint256 base, uint256 exponent) private view returns (uint256 out) {
        (, bytes memory result) = address(5).staticcall(abi.encode(32, 32, 32, base, exponent, P));
        out = abi.decode(result, (uint256));
    }

    // ── bytes ──

    /// @notice SHA-512, in two halves.
    function sha512(bytes memory data) internal pure returns (uint256 left, uint256 right) {
        uint256 zeros = 127 - (data.length + 16) % 128;
        bytes memory padded = bytes.concat(data, hex"80", new bytes(zeros), bytes16(uint128(data.length * 8)));
        bytes memory constants = K;
        left = 0x6a09e667f3bcc908bb67ae8584caa73b3c6ef372fe94f82ba54ff53a5f1d36f1;
        right = 0x510e527fade682d19b05688c2b3e6c1f1f83d9abfb41bd6b5be0cd19137e2179;
        // left holds the words a, b, c, d and right e, f, g, h, 64 bits each.
        assembly ("memory-safe") {
            let w := mload(0x40)
            let mask := 0xffffffffffffffff
            for { let at := 32 } lt(at, mload(padded)) { at := add(at, 128) } {
                // 80 words out of 16
                for { let i := 0 } lt(i, 16) { i := add(i, 1) } {
                    mstore(add(w, shl(5, i)), shr(192, mload(add(add(padded, at), shl(3, i)))))
                }
                for { let p := add(w, 512) } lt(p, add(w, 2560)) { p := add(p, 32) } {
                    // Two copies side by side: then a rotation is a shift.
                    let x := mload(sub(p, 480))
                    let xx := or(x, shl(64, x))
                    let sum := xor(and(xor(shr(1, xx), shr(8, xx)), mask), shr(7, x))
                    x := mload(sub(p, 64))
                    xx := or(x, shl(64, x))
                    sum := add(sum, xor(and(xor(shr(19, xx), shr(61, xx)), mask), shr(6, x)))
                    sum := add(sum, add(mload(sub(p, 512)), mload(sub(p, 224))))
                    mstore(p, and(sum, mask))
                }
                let l := left
                let r := right
                for { let i := 0 } lt(i, 80) { i := add(i, 1) } {
                    let e := shr(192, r)
                    let ee := or(e, shl(64, e))
                    let g := shr(64, r)
                    let t := and(xor(xor(shr(14, ee), shr(18, ee)), shr(41, ee)), mask)
                    t := add(t, and(xor(g, and(e, xor(shr(128, r), g))), mask))
                    t := add(t, add(and(r, mask), mload(add(w, shl(5, i)))))
                    t := add(t, shr(192, mload(add(add(constants, 32), shl(3, i)))))
                    // A shift by 192 drops what does not fit into 64 bits.
                    r := or(shl(192, add(t, and(l, mask))), shr(64, r))
                    let a := shr(192, l)
                    ee := or(a, shl(64, a))
                    t := add(t, and(xor(xor(shr(28, ee), shr(34, ee)), shr(39, ee)), mask))
                    e := shr(128, l)
                    g := shr(64, l)
                    t := add(t, and(or(and(a, e), and(g, or(a, e))), mask))
                    l := or(shl(192, t), shr(64, l))
                }
                // Four sums of 64 bits, two at a time.
                mask := 0x0000000000000000ffffffffffffffff0000000000000000ffffffffffffffff
                left :=
                    or(
                        and(add(and(left, mask), and(l, mask)), mask),
                        shl(64, and(add(and(shr(64, left), mask), and(shr(64, l), mask)), mask))
                    )
                right :=
                    or(
                        and(add(and(right, mask), and(r, mask)), mask),
                        shl(64, and(add(and(shr(64, right), mask), and(shr(64, r), mask)), mask))
                    )
                mask := 0xffffffffffffffff
            }
        }
    }

    /// @dev The same bytes, last one first.
    function _reverse(uint256 v) private pure returns (uint256) {
        uint256 m = type(uint256).max / 0x101; // every other byte
        v = (v >> 8 & m) | (v & m) << 8;
        m = type(uint256).max / 0x10001;
        v = (v >> 16 & m) | (v & m) << 16;
        m = type(uint256).max / 0x100000001;
        v = (v >> 32 & m) | (v & m) << 32;
        m = type(uint256).max / 0x10000000000000001;
        v = (v >> 64 & m) | (v & m) << 64;
        return v >> 128 | v << 128;
    }

    /// @dev The first 64 bits behind the point of the cube roots of the first 80 primes.
    bytes private constant K = hex"428a2f98d728ae227137449123ef65cdb5c0fbcfec4d3b2fe9b5dba58189dbbc"
        hex"3956c25bf348b53859f111f1b605d019923f82a4af194f9bab1c5ed5da6d8118"
        hex"d807aa98a303024212835b0145706fbe243185be4ee4b28c550c7dc3d5ffb4e2"
        hex"72be5d74f27b896f80deb1fe3b1696b19bdc06a725c71235c19bf174cf692694"
        hex"e49b69c19ef14ad2efbe4786384f25e30fc19dc68b8cd5b5240ca1cc77ac9c65"
        hex"2de92c6f592b02754a7484aa6ea6e4835cb0a9dcbd41fbd476f988da831153b5"
        hex"983e5152ee66dfaba831c66d2db43210b00327c898fb213fbf597fc7beef0ee4"
        hex"c6e00bf33da88fc2d5a79147930aa72506ca6351e003826f142929670a0e6e70"
        hex"27b70a8546d22ffc2e1b21385c26c9264d2c6dfc5ac42aed53380d139d95b3df"
        hex"650a73548baf63de766a0abb3c77b2a881c2c92e47edaee692722c851482353b"
        hex"a2bfe8a14cf10364a81a664bbc423001c24b8b70d0f89791c76c51a30654be30"
        hex"d192e819d6ef5218d69906245565a910f40e35855771202a106aa07032bbd1b8"
        hex"19a4c116b8d2d0c81e376c085141ab532748774cdf8eeb9934b0bcb5e19b48a8"
        hex"391c0cb3c5c95a634ed8aa4ae3418acb5b9cca4f7763e373682e6ff3d6b2b8a3"
        hex"748f82ee5defb2fc78a5636f43172f6084c87814a1f0ab728cc702081a6439ec"
        hex"90befffa23631e28a4506cebde82bde9bef9a3f7b2c67915c67178f2e372532b"
        hex"ca273eceea26619cd186b8c721c0c207eada7dd6cde0eb1ef57d4f7fee6ed178"
        hex"06f067aa72176fba0a637dc5a2c898a6113f9804bef90dae1b710b35131c471b"
        hex"28db77f523047d8432caab7b40c724933c9ebe0a15c9bebc431d67c49c100d4c"
        hex"4cc5d4becb3e42b6597f299cfc657e2a5fcb6fab3ad6faec6c44198c4a475817";
}
