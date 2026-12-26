// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Terms} from "src/IReader.sol";
import {Nest} from "src/Nest.sol";
import {Coop} from "test/support/Coop.sol";

/// Everybody does what they like, in any order. The books always have to balance.
contract InvariantTest is Coop {
    uint256 internal paid;
    uint256 internal swapped;
    uint256 internal swappedByStrangers;
    uint256 internal opened;

    function setUp() public override {
        super.setUp();
        opened = _now();
        targetContract(address(this));
        bytes4[] memory acts = new bytes4[](6);
        (acts[0], acts[1], acts[2]) = (this.pay.selector, this.split.selector, this.strangerHatches.selector);
        (acts[3], acts[4], acts[5]) = (this.ownerHatches.selector, this.take.selector, this.change.selector);
        targetSelector(FuzzSelector(address(this), acts));
    }

    function pay(uint256 amount, uint256 time) external {
        skip(time % 1 days);
        amount = bound(amount, 1, 20_000 ether);
        _pay(amount);
        paid += amount;
    }

    function split() external {
        nest.split();
    }

    function strangerHatches(uint256 amount, uint256 price, uint256 time) external {
        skip(time % 1 days);
        uint256 egg = nest.egg();
        Terms memory terms =
            _terms(amount % 3 == 0 ? bound(amount, 0, 2000 ether) : egg < 1000 ether ? egg : 1000 ether);
        terms.price = bound(price, 9600, 10_000);
        vm.prank(stranger);
        try nest.hatch(abi.encode(terms)) {
            assertGe(terms.amountIn, 4.5 ether);
            assertLe(terms.amountIn, 1000 ether);
            assertGe(terms.price, 9700);
            swapped += terms.amountIn;
            swappedByStrangers += terms.amountIn;
        } catch {}
    }

    function ownerHatches(uint256 amount) external {
        Terms memory terms = _terms(bound(amount, 0, nest.egg()));
        _hatch(owner, terms);
        swapped += terms.amountIn;
    }

    function take(uint256 amount) external {
        amount = bound(amount, 0, nest.egg());
        vm.prank(owner);
        nest.take(amount);
    }

    function change(uint16 share) external {
        vm.prank(owner);
        nest.change(owner, share % 10_001, ZEC, reader);
    }

    /// Whatever has happened before, an egg that is big enough can be hatched by a stranger within a day, or
    /// ten minutes later if the price is not one of the best.
    function afterInvariant() public {
        vm.prank(owner);
        nest.change(owner, 10_000, ZEC, reader);
        _pay(5 ether);
        nest.split();
        skip(1 days + 10 minutes);
        uint256 egg = nest.egg();
        _hatch(stranger, _terms(egg < 1000 ether ? egg : 1000 ether));
    }

    function invariant_everyDollarIsSomewhere() public view {
        uint256 held = USDT.balanceOf(address(nest));
        assertEq(paid, USDT.balanceOf(owner) + swapped + held);
        assertGe(held, nest.egg());
        assertLe(nest.arrived(), paid);
        assertEq(USDT.balanceOf(stranger), 0);
    }

    function invariant_strangersAreSlow() public view {
        assertLe(swappedByStrangers, 1000 ether * ((_now() - opened) / 1 days + 1));
    }

    function invariant_warmWhenBigEnough() public view {
        assertEq(nest.warm() == 0, nest.egg() < nest.SMALLEST());
        assertLe(nest.warm(), _now() + 1 days);
    }
}
