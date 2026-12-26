// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {IReader, Terms} from "src/IReader.sol";
import {Nest} from "src/Nest.sol";
import {Nests} from "src/Nests.sol";
import {Coop, Gullible, PlayMoney} from "test/support/Coop.sol";

contract NestTest is Coop {
    // ── splitting ──

    /// What cannot be divided goes home.
    function test_crumbs() public {
        _pay(19);
        nest.split();
        assertEq(nest.egg(), 1);
        assertEq(USDT.balanceOf(owner), 18);
    }

    function test_split() public {
        _pay(200 ether);
        vm.prank(stranger);
        nest.split();
        assertEq(USDT.balanceOf(owner), 180 ether);
        assertEq(nest.egg(), 20 ether);
        assertEq(nest.arrived(), 200 ether);
        nest.split(); // nothing new
        assertEq(USDT.balanceOf(owner), 180 ether);
        _pay(50 ether);
        nest.split();
        assertEq(USDT.balanceOf(owner), 225 ether);
        assertEq(nest.egg(), 25 ether);
        assertEq(nest.arrived(), 250 ether);
    }

    /// The pay can be there before the nest is.
    function test_payFirst() public {
        address later = nests.addressOf(owner, 2500, ZEC);
        USDT.mint(later, 100 ether);
        assertEq(later.code.length, 0);
        assertEq(address(nests.split(owner, 2500, ZEC)), later);
        assertEq(USDT.balanceOf(owner), 75 ether);
        assertEq(Nest(payable(later)).egg(), 25 ether);
        nests.split(owner, 2500, ZEC); // again: nothing happens
        assertEq(nests.count(), 2);
    }

    function test_allOrNothing() public {
        Nest all = nests.split(owner, 10_000, ZEC);
        USDT.mint(address(all), 7 ether);
        all.split();
        assertEq(all.egg(), 7 ether);
        Nest none = nests.split(owner, 0, ZEC);
        USDT.mint(address(none), 7 ether);
        none.split();
        assertEq(none.egg(), 0);
        assertEq(USDT.balanceOf(owner), 7 ether);
    }

    // ── hatching ──

    function test_hatch() public {
        _egg(20 ether);
        Terms memory terms = _terms(20 ether);
        _hatch(stranger, terms);
        assertEq(USDT.balanceOf(terms.deposit), 20 ether);
        assertEq(USDT.balanceOf(address(nest)), 0);
        assertEq(nest.egg(), 0);
        assertEq(nest.warm(), 0);
        assertEq(nests.claimedBy(terms.deposit), address(nest));
        Nest.Hatch[] memory all = nest.hatches();
        assertEq(all.length, 1);
        assertEq(all[0].deposit, terms.deposit);
        assertEq(all[0].time, _now());
        assertEq(all[0].amountIn, 20 ether);
        assertEq(all[0].amountOut, terms.amountOut);
    }

    function test_smallEggsWait() public {
        _egg(4.99 ether);
        assertEq(nest.warm(), 0);
        _refused(stranger, _terms(4.99 ether), Nest.TooSoon.selector);
        _pay(0.1 ether);
        nest.split();
        assertEq(nest.warm(), _now());
        skip(20 minutes);
        _hatch(stranger, _terms(5 ether));
    }

    /// Strangers can hatch once a day, and no more than 1,000 USDT.
    function test_onceADay() public {
        _egg(2500 ether);
        _refused(stranger, _terms(1000 ether + 1), Nest.WrongAmount.selector);
        _hatch(stranger, _terms(1000 ether));
        uint256 first = _now();
        assertEq(nest.warm(), first + 1 days);
        skip(1 days - 1);
        _refused(stranger, _terms(1000 ether), Nest.TooSoon.selector);
        skip(1 + 20 minutes);
        _hatch(stranger, _terms(1000 ether));
        // The next egg grows warm on the same day: it waits, too.
        skip(3 hours);
        uint256 second = _now() - 3 hours;
        _egg(1000 ether);
        assertEq(nest.warm(), second + 1 days);
        vm.warp(second + 2 days);
        _hatch(stranger, _terms(1000 ether));
        assertEq(nest.egg(), 500 ether);
    }

    /// An egg that is empty for a while still waits for its day.
    function test_onceADayWhenEmpty() public {
        _egg(20 ether);
        _hatch(stranger, _terms(20 ether));
        uint256 first = _now();
        skip(1 hours);
        _pay(200 ether);
        nest.split();
        assertEq(nest.warm(), first + 1 days);
        skip(10 days);
        _hatch(stranger, _terms(20 ether));
        skip(3 days);
        _pay(200 ether);
        nest.split();
        assertEq(nest.warm(), _now());
    }

    /// Not crumb by crumb: every swap costs a fee.
    function test_nearlyAllOfIt() public {
        _egg(20 ether);
        _refused(stranger, _terms(20 ether + 1), Nest.WrongAmount.selector);
        _refused(stranger, _terms(18 ether - 1), Nest.WrongAmount.selector);
        _hatch(stranger, _terms(18 ether));
        assertEq(nest.egg(), 2 ether);
    }

    /// Whoever pays a crumb now and then cannot keep the price up, nor the egg from hatching.
    function test_crumbsDoNotCool() public {
        _egg(20 ether);
        uint256 since = nest.warm();
        skip(50 minutes);
        _pay(1 ether);
        nest.split();
        assertEq(nest.warm(), since);
        assertEq(nest.leastPrice(), 9700);
    }

    /// The price to reach falls by half a percent every ten minutes, to 97%.
    function test_price() public {
        _pay(200 ether);
        nest.split();
        assertEq(nest.leastPrice(), 9950);
        Terms memory terms = _terms(20 ether);
        terms.price = 9949;
        _refused(stranger, terms, abi.encodeWithSelector(Nest.BadPrice.selector, 9949, 9950));
        skip(10 minutes - 1);
        _refused(stranger, terms, abi.encodeWithSelector(Nest.BadPrice.selector, 9949, 9950));
        skip(1);
        assertEq(nest.leastPrice(), 9900);
        skip(40 minutes - 1);
        assertEq(nest.leastPrice(), 9750);
        skip(1);
        assertEq(nest.leastPrice(), 9700);
        skip(100 days);
        assertEq(nest.leastPrice(), 9700);
        terms = _terms(20 ether);
        terms.price = 9699;
        _refused(stranger, terms, abi.encodeWithSelector(Nest.BadPrice.selector, 9699, 9700));
        terms.price = 9700;
        _hatch(stranger, terms);
        _egg(10 ether);
        assertEq(nest.leastPrice(), 9950); // tomorrow's egg starts high again
    }

    /// If the fee of the Zcash network eats a tenth of it, the egg waits until it is bigger.
    function test_networkFee() public {
        _egg(20 ether);
        Terms memory terms = _terms(20 ether);
        terms.worth = 8999;
        _refused(stranger, terms, abi.encodeWithSelector(Nest.BadPrice.selector, 8999, 9000));
        terms.worth = 9000;
        _hatch(stranger, terms);
    }

    function test_oldOffers() public {
        _egg(20 ether);
        Terms memory terms = _terms(20 ether);
        terms.made = _now() - 20 minutes - 1;
        _refused(stranger, terms, Nest.WrongTime.selector);
        _refused(owner, terms, Nest.WrongTime.selector);
        terms.made = _now() - 20 minutes;
        _hatch(stranger, terms);
    }

    function test_refundTime() public {
        _egg(40 ether);
        Terms memory terms = _terms(20 ether);
        terms.refund = _now() + 30 minutes - 1;
        _refused(owner, terms, Nest.WrongTime.selector);
        terms.refund = _now() + 1 days + 1;
        _refused(owner, terms, Nest.WrongTime.selector);
        terms.refund = _now() + 1 days;
        _hatch(owner, terms);
        terms = _terms(20 ether);
        terms.refund = _now() + 30 minutes;
        _hatch(owner, terms);
    }

    /// The service gives every offer an address of its own. No nest pays to the same one twice, and no two nests do.
    function test_eachOfferOnce() public {
        _egg(20 ether);
        Terms memory terms = _terms(20 ether);
        _hatch(stranger, terms);
        _egg(20 ether);
        skip(1 days);
        terms.made = _now();
        terms.refund = _now() + 1 hours;
        _refused(stranger, terms, Nests.UsedOffer.selector);
        _refused(owner, terms, Nests.UsedOffer.selector);

        Nest second = nests.split(owner, 5000, ZEC);
        USDT.mint(address(second), 40 ether);
        second.split();
        skip(50 minutes);
        (terms.made, terms.refund) = (_now(), _now() + 1 hours);
        vm.expectRevert(Nests.UsedOffer.selector);
        second.hatch(abi.encode(terms));
    }

    function test_onlyNestsClaim() public {
        vm.expectRevert(Nests.NoNest.selector);
        nests.claim(address(1));
    }

    // ── the owner ──

    /// The owner may hatch when they like, as much as they like, at any price. But only once per offer, and in time.
    function test_theOwnerHatches() public {
        _pay(30_000 ether);
        nest.split();
        Terms memory terms = _terms(2500 ether);
        (terms.price, terms.worth) = (1, 1);
        _hatch(owner, terms);
        _hatch(owner, _terms(1 ether));
        _refused(owner, _terms(499 ether + 1), Nest.WrongAmount.selector);
        _hatch(owner, _terms(499 ether));
        assertEq(nest.egg(), 0);
        assertEq(nest.hatches().length, 3);
    }

    function test_take() public {
        _egg(20 ether);
        uint256 before = USDT.balanceOf(owner);
        vm.prank(owner);
        nest.take(16 ether);
        assertEq(USDT.balanceOf(owner), before + 16 ether);
        assertEq(nest.egg(), 4 ether);
        assertEq(nest.warm(), 0);
        vm.prank(owner);
        vm.expectRevert();
        nest.take(4 ether + 1);
        vm.prank(owner);
        nest.take(4 ether);
        assertEq(USDT.balanceOf(address(nest)), 0);
    }

    /// What has arrived before a change is split the old way.
    function test_change() public {
        _pay(100 ether);
        address home = makeAddr("home");
        IReader second = new Gullible();
        vm.prank(owner);
        nest.change(home, 5000, "u1elsewhere", second);
        assertEq(USDT.balanceOf(owner), 90 ether);
        assertEq(nest.egg(), 10 ether);
        _pay(100 ether);
        nest.split();
        assertEq(USDT.balanceOf(home), 50 ether);
        assertEq(nest.egg(), 60 ether);
        assertEq(nest.zec(), "u1elsewhere");
        assertEq(address(nest.reader()), address(second));
        assertEq(nest.owner(), owner);
        // The address is still the one that was given to the payer.
        assertEq(address(nest), nests.addressOf(owner, 1000, ZEC));
        vm.prank(owner);
        nest.take(60 ether);
        assertEq(USDT.balanceOf(home), 110 ether);
    }

    function test_nobodyElse() public {
        _egg(20 ether);
        vm.startPrank(stranger);
        vm.expectRevert(Nest.NotYours.selector);
        nest.take(1);
        vm.expectRevert(Nest.NotYours.selector);
        nest.change(stranger, 0, ZEC, reader);
        vm.expectRevert(Nest.NotYours.selector);
        nest.settle(stranger, 0, ZEC, reader);
        vm.stopPrank();
        vm.prank(address(nests));
        vm.expectRevert(Nest.NotYours.selector);
        nest.settle(stranger, 0, ZEC, reader);
        // Nor can anybody move into the contract that all nests are copies of.
        Nest model = Nest(payable(vm.computeCreateAddress(address(nests), 1)));
        assertEq(address(model.nests()), address(nests));
        vm.prank(stranger);
        vm.expectRevert(Nest.NotYours.selector);
        model.settle(stranger, 0, ZEC, reader);
    }

    function test_badSettings() public {
        vm.startPrank(owner);
        vm.expectRevert(Nest.BadSettings.selector);
        nest.change(address(0), 1000, ZEC, reader);
        vm.expectRevert(Nest.BadSettings.selector);
        nest.change(address(nest), 1000, ZEC, reader);
        vm.expectRevert(Nest.BadSettings.selector);
        nest.change(owner, 10_001, ZEC, reader);
        vm.expectRevert(Nest.BadSettings.selector);
        nest.change(owner, 1000, "", reader);
        vm.stopPrank();
        // Nor is an address given out for a nest that could not be made.
        vm.expectRevert(Nests.BadSettings.selector);
        nests.addressOf(owner, 10_001, ZEC);
        vm.expectRevert(Nests.BadSettings.selector);
        nests.addressOf(address(0), 1000, ZEC);
        vm.expectRevert(Nests.BadSettings.selector);
        nests.addressOf(owner, 1000, "");
    }

    // ── other money ──

    function test_forward() public {
        PlayMoney other = new PlayMoney();
        other.mint(address(nest), 5 ether);
        vm.deal(address(this), 1 ether);
        (bool sent,) = address(nest).call{value: 1 ether}("");
        assertTrue(sent);
        _egg(20 ether);
        _pay(100 ether);
        uint256 before = USDT.balanceOf(owner);
        vm.startPrank(stranger);
        nest.forward(address(other));
        nest.forward(address(0));
        nest.forward(address(USDT)); // is split, and the egg stays
        vm.stopPrank();
        assertEq(other.balanceOf(owner), 5 ether);
        assertEq(owner.balance, 1 ether);
        assertEq(USDT.balanceOf(owner), before + 90 ether);
        assertEq(nest.egg(), 30 ether);
    }

    // ── where they come from ──

    function test_nests() public {
        Nest second = nests.split(stranger, 1, ZEC);
        assertEq(nests.count(), 2);
        address[] memory all = nests.list(0, 2);
        assertEq(all[0], address(nest));
        assertEq(all[1], address(second));
        assertTrue(nests.isNest(address(second)));
        assertEq(address(second.nests()), address(nests));
        assertEq(second.owner(), stranger);
        assertEq(second.home(), stranger);
        // Another share, owner or Zcash address: another nest.
        assertTrue(nests.addressOf(owner, 1001, ZEC) != address(nest));
        assertTrue(nests.addressOf(stranger, 1000, ZEC) != address(nest));
        assertTrue(nests.addressOf(owner, 1000, "u1elsewhere") != address(nest));
    }
}
