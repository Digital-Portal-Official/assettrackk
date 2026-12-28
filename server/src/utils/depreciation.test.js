import assert from "node:assert/strict";
import test from "node:test";
import { depreciationSchedule } from "./depreciation.js";

const sample = {
  purchaseDate: "2020-01-01T00:00:00.000Z",
  purchaseCost: 10000,
  salvageValue: 1000,
  usefulLife: 5,
  depreciationMethod: "straight_line"
};

test("straight-line depreciation follows calendar anniversaries and prorates partial years", () => {
  const twoYears = depreciationSchedule(sample, new Date("2022-01-01T00:00:00.000Z"));
  assert.equal(twoYears.accumulatedDepreciation, 3600);
  assert.equal(twoYears.currentBookValue, 6400);
  assert.equal(twoYears.schedule.length, 5);
  assert.equal(twoYears.schedule[4].closingBookValue, 1000);

  const halfYear = depreciationSchedule(sample, new Date("2020-07-01T00:00:00.000Z"));
  assert.ok(halfYear.accumulatedDepreciation > 0);
  assert.ok(halfYear.accumulatedDepreciation < 900);
});

test("declining balance never writes down the asset below salvage value", () => {
  const result = depreciationSchedule({ ...sample, depreciationMethod: "declining_balance" }, new Date("2030-01-01T00:00:00.000Z"));
  assert.equal(result.schedule.length, 5);
  assert.equal(result.currentBookValue, 1000);
  assert.ok(result.schedule.every((row) => row.closingBookValue >= sample.salvageValue));
  assert.ok(result.schedule.every((row) => row.depreciation >= 0));
});

test("zero-cost assets and dates before purchase cannot produce negative book values", () => {
  const result = depreciationSchedule({
    ...sample,
    purchaseCost: 0,
    salvageValue: 0
  }, new Date("2019-01-01T00:00:00.000Z"));
  assert.equal(result.accumulatedDepreciation, 0);
  assert.equal(result.currentBookValue, 0);
  assert.equal(result.yearsElapsed, 0);
});
