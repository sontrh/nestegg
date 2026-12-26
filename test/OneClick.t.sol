// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Test} from "forge-std/Test.sol";
import {Terms} from "src/IReader.sol";
import {Offer, OneClick} from "src/OneClick.sol";

/// @dev Opens the small functions to the tests.
contract Open is OneClick(0) {
    function time(string memory value) external pure returns (uint256) {
        return _time(value);
    }

    function millionths(string memory value) external pure returns (uint256) {
        return _millionths(value);
    }
}

/// Real offers of 1Click's, recorded once and never used: test/fixtures/quotes.mjs.
contract OneClickTest is Test {
    /// ed25519:reYaWhvwu8Jzo3WUM3zhn6VrhuMEF4eADL17qtRVifc
    bytes32 internal constant KEY = 0x0cb7e949e3871ecf284a50b8e774ab29b3f7b2363e398cef1df2e94457b7e943;
    OneClick internal reader = new OneClick(KEY);
    string internal json = vm.readFile("test/fixtures/quotes.json");
    string internal zec = vm.parseJsonString(json, ".zec");
    address internal home = vm.parseJsonAddress(json, ".home");

    function test_realOffers() public {
        uint256[4] memory amounts = [uint256(5 ether), 20 ether, 1000 ether, 123456789012345678901];
        string[4] memory names = ["five", "twenty", "thousand", "uneven"];
        for (uint256 i; i < names.length; ++i) {
            bytes memory offer = _offer(names[i]);
            Offer memory o = abi.decode(offer, (Offer));
            assertEq(reader.text(o, zec, home), vm.parseJsonString(json, string.concat(".", names[i], ".text")));
            uint256 before = gasleft();
            Terms memory terms = reader.read(offer, zec, home);
            emit log_named_uint("gas to read an offer", before - gasleft());
            assertEq(terms.amountIn, amounts[i]);
            assertEq(terms.amountOut, vm.parseJsonUint(json, string.concat(".", names[i], ".out")));
            assertEq(terms.deposit, o.depositAddress);
            assertEq(terms.made, vm.parseJsonUint(json, string.concat(".", names[i], ".made")));
            assertEq(terms.refund, vm.parseJsonUint(json, string.concat(".", names[i], ".refund")));
            // The fee of the Zcash network weighs on small eggs only. Before it, the price is the same for all.
            assertGt(terms.price, 9930);
            assertLt(terms.price, 9970);
            assertGt(terms.worth, i == 0 ? 9400 : 9800);
        }
    }

    /// 1Click does not sign the fee that somebody adds for themselves, but the price tells.
    function test_hiddenFees() public view {
        Terms memory terms = reader.read(_offer("hiddenFee"), zec, home); // 3%
        assertGt(terms.price, 9600);
        assertLt(terms.price, 9690);
        terms = reader.read(_offer("smallHiddenFee"), zec, home); // 1%
        assertGt(terms.price, 9850);
        assertLt(terms.price, 9890);
    }

    /// Real signatures under terms that are not ours.
    function test_otherTerms() public {
        string[6] memory names = ["slippage", "referral", "waiting", "flexible", "otherZec", "otherHome"];
        for (uint256 i; i < names.length; ++i) {
            bytes memory offer = _offer(names[i]);
            vm.expectRevert(OneClick.NotSigned.selector);
            reader.read(offer, zec, home);
        }
        // They are good where they belong.
        reader.read(_offer("otherZec"), vm.parseJsonString(json, ".other"), home);
        reader.read(_offer("otherHome"), zec, 0x2222222222222222222222222222222222222222);
    }

    function test_refundTimes() public view {
        Terms memory terms = reader.read(_offer("refundSoon"), zec, home);
        assertApproxEqAbs(terms.refund, terms.made + 1 minutes, 2);
        terms = reader.read(_offer("refundLate"), zec, home);
        assertApproxEqAbs(terms.refund, terms.made + 365 days, 2);
    }

    /// Change any one of the sixteen fields, and the signature does not fit any more.
    function test_everyField() public {
        bytes memory offer = _offer("twenty");
        for (uint256 i; i < 16; ++i) {
            Offer memory o = abi.decode(offer, (Offer));
            if (i == 0) o.amountIn += 1;
            if (i == 1) o.amountInFormatted = "20.1";
            if (i == 2) o.amountInUsd = "1.0";
            if (i == 3) o.amountOut += 1;
            if (i == 4) o.amountOutFormatted = "1.0";
            if (i == 5) o.amountOutUsd = "100.0";
            if (i == 6) o.deadline = "2030-12-26T15:12:53.989Z";
            if (i == 7) o.depositAddress = address(this);
            if (i == 8) o.minAmountOut -= 1;
            if (i == 9) o.refundFee = "";
            if (i == 10) o.timeEstimate += 1;
            if (i == 11) o.timeWhenInactive = "2030-12-26T15:12:53.989Z";
            if (i == 12) o.timestamp = "2030-12-26T15:12:53.989Z";
            if (i == 13) o.withdrawFee = "1";
            if (i == 14) o.r ^= bytes32(uint256(1));
            if (i == 15) o.s ^= bytes32(uint256(1) << 128);
            vm.expectRevert(OneClick.NotSigned.selector);
            reader.read(abi.encode(o), zec, home);
        }
    }

    /// With a quote mark in one of the numbers, the text could say something that the fields do not.
    function test_noQuoteMarks() public {
        Offer memory o = abi.decode(_offer("twenty"), (Offer));
        string[5] memory bad = ['20.0","amountOut":"1', "20 0", "20,0", "20\\n", unicode"２０"];
        for (uint256 i; i < bad.length; ++i) {
            o.amountInFormatted = bad[i];
            vm.expectRevert(OneClick.BadText.selector);
            reader.read(abi.encode(o), zec, home);
        }
        for (uint256 i; i < 9; ++i) {
            o = abi.decode(_offer("twenty"), (Offer));
            string memory more = '1","recipient":"1';
            if (i == 0) o.amountInFormatted = more;
            if (i == 1) o.amountInUsd = more;
            if (i == 2) o.amountOutFormatted = more;
            if (i == 3) o.amountOutUsd = more;
            if (i == 4) o.deadline = more;
            if (i == 5) o.refundFee = more;
            if (i == 6) o.timeWhenInactive = more;
            if (i == 7) o.timestamp = more;
            if (i == 8) o.withdrawFee = more;
            vm.expectRevert(OneClick.BadText.selector);
            reader.read(abi.encode(o), zec, home);
        }
    }

    /// 1Click leaves out a fee that it does not have, and so do we.
    function test_noFees() public view {
        Offer memory o = abi.decode(_offer("twenty"), (Offer));
        string memory signed = vm.parseJsonString(json, ".twenty.text");
        signed = vm.replace(signed, string.concat('"refundFee":"', o.refundFee, '",'), "");
        signed = vm.replace(signed, string.concat(',"withdrawFee":"', o.withdrawFee, '"'), "");
        (o.refundFee, o.withdrawFee) = ("", "");
        assertEq(reader.text(o, zec, home), signed);
    }

    function test_zeroInFront() public {
        OneClick ours = new OneClick(vm.parseJsonBytes32(json, ".zeroInFront.key"));
        bytes memory offer = _offer("zeroInFront");
        Offer memory o = abi.decode(offer, (Offer));
        assertEq(sha256(bytes(ours.text(o, zec, home)))[0], bytes1(0));
        ours.read(offer, zec, home);
        vm.expectRevert(OneClick.NotSigned.selector);
        reader.read(offer, zec, home);
    }

    function test_times() public {
        Open open = new Open();
        assertEq(open.time("1970-01-01T00:00:00.000Z"), 0);
        assertEq(open.time("2000-02-29T12:34:56.789Z"), 951827696);
        assertEq(open.time("2026-12-26T15:12:53.989Z"), 1798297973);
        assertEq(open.time("2027-01-01T00:00:00.000Z"), 1798761600);
        assertEq(open.time("2027-02-28T23:59:59.999Z"), 1803859199);
        assertEq(open.time("2027-03-01T00:00:00.000Z"), 1803859200);
        assertEq(open.time("2028-02-29T00:00:00.000Z"), 1835395200);
        assertEq(open.time("2028-03-01T00:00:00.000Z"), 1835481600);
        assertEq(open.time("2100-03-01T00:00:00.000Z"), 4107542400); // 2100 is no leap year
        vm.expectRevert(OneClick.BadText.selector);
        open.time("2026-12-26T15:12:53Z");
        vm.expectRevert(OneClick.BadText.selector);
        open.time("2026-1T-26T15:12:53.989Z");
    }

    /// Every day of 200 years, against the calendar of the machine that runs the tests.
    function test_calendar() public {
        Open open = new Open();
        uint256 day;
        for (uint256 year = 1970; year < 2170; ++year) {
            bool leap = year % 4 == 0 && (year % 100 != 0 || year % 400 == 0);
            uint8[12] memory length = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
            for (uint256 month = 1; month <= 12; ++month) {
                string memory start = string.concat(vm.toString(year), "-", _two(month), "-");
                assertEq(open.time(string.concat(start, "01T00:00:00.000Z")), day * 1 days);
                day += length[month - 1];
                assertEq(open.time(string.concat(start, _two(length[month - 1]), "T23:59:59.000Z")), day * 1 days - 1);
            }
        }
    }

    function test_numbers() public {
        Open open = new Open();
        assertEq(open.millionths("19.603984857600"), 19_603_984);
        assertEq(open.millionths("0.5"), 500_000);
        assertEq(open.millionths("7"), 7_000_000);
        assertEq(open.millionths("7."), 7_000_000);
        assertEq(open.millionths("1234567.000001"), 1_234_567_000_001);
        assertEq(open.millionths(""), 0);
        vm.expectRevert(OneClick.BadText.selector);
        open.millionths("1.2.3");
        vm.expectRevert(OneClick.BadText.selector);
        open.millionths("1e6");
    }

    function _offer(string memory name) private view returns (bytes memory) {
        return vm.parseJsonBytes(json, string.concat(".", name, ".offer"));
    }

    function _two(uint256 n) private pure returns (string memory) {
        return string.concat(n < 10 ? "0" : "", vm.toString(n));
    }
}
