import { test } from "node:test";
import assert from "node:assert/strict";
import { round2, visitPrice, dadMowShares, dadHourlyShare, myPayFromDad } from "../../app/js/money.js";

import { S } from "../support/fixtures.js";
const liz = { mowPrice: 60, fallPrice: 100, fallStart: "2027-11-01" };

test("round2", () => { assert.equal(round2(14.5833), 14.58); assert.equal(round2(1.005), 1.01); });
test("regular price before fall start", () => assert.equal(visitPrice(liz, "2027-10-31"), 60));
test("fall price on fall start", () => assert.equal(visitPrice(liz, "2027-11-01"), 100));
test("blank fall start means Oct 1", () => assert.equal(visitPrice({ mowPrice: 60, fallPrice: 100, fallStart: "" }, "2027-10-01"), 100));
test("fall start uses the entry's year", () => assert.equal(visitPrice({ mowPrice: 60, fallPrice: 100, fallStart: "" }, "2028-04-12"), 60));
test("no fall price keeps regular", () => assert.equal(visitPrice({ mowPrice: 50, fallPrice: null, fallStart: "" }, "2027-11-15"), 50));
test("no mow price gives null", () => assert.equal(visitPrice({ mowPrice: null, fallPrice: null, fallStart: "" }, "2027-05-01"), null));

test("50/50 and hourly with dad's equipment", () =>
  assert.deepEqual(dadMowShares({ price: 60, withDad: true, minutes: 30, settings: S }), { fifty: 30, hourly: 26.5 }));
test("hourly without dad's equipment", () =>
  assert.deepEqual(dadMowShares({ price: 60, withDad: true, minutes: 30, settings: { ...S, dadEquipmentOnMyLawns: false } }), { fifty: 30, hourly: 17.5 }));
test("no minutes means hourly unknown", () =>
  assert.deepEqual(dadMowShares({ price: 75, withDad: true, minutes: null, settings: S }), { fifty: 37.5, hourly: null }));
test("without dad both are zero", () =>
  assert.deepEqual(dadMowShares({ price: 60, withDad: false, minutes: 30, settings: S }), { fifty: 0, hourly: 0 }));
test("rounds to cents", () =>
  assert.equal(dadMowShares({ price: 70, withDad: true, minutes: 25, settings: S }).hourly, 25.08));

test("dad hourly share", () => { assert.equal(dadHourlyShare(1.5, S), 60); assert.equal(dadHourlyShare(null, S), 0); });
test("my pay from dad", () => { assert.equal(myPayFromDad("Mowing", 4, S), 140); assert.equal(myPayFromDad("Project", 4, S), 160); });
test("a fall start date left over from last year still applies by month and day", () => {
  assert.equal(visitPrice(liz, "2028-11-05"), 100);
  assert.equal(visitPrice(liz, "2028-10-20"), 60);
});
