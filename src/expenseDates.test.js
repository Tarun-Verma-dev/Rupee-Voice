import assert from "node:assert/strict";
import test from "node:test";
import { getPeriodRange, movePeriod } from "./expenseDates.js";

test("builds Monday-to-Sunday weekly ranges", () => {
  assert.deepEqual(getPeriodRange("week", "2026-04-15"), {
    start: "2026-04-13",
    end: "2026-04-19",
  });
  assert.deepEqual(getPeriodRange("week", "2026-04-19"), {
    start: "2026-04-13",
    end: "2026-04-19",
  });
});

test("builds exact day and month ranges", () => {
  assert.deepEqual(getPeriodRange("day", "2026-02-28"), {
    start: "2026-02-28",
    end: "2026-02-28",
  });
  assert.deepEqual(getPeriodRange("month", "2024-02-15"), {
    start: "2024-02-01",
    end: "2024-02-29",
  });
});

test("moves across month and year boundaries", () => {
  assert.equal(movePeriod("2026-12-31", "month", 1), "2027-01-01");
  assert.equal(movePeriod("2026-01-01", "month", -1), "2025-12-01");
  assert.equal(movePeriod("2026-04-15", "week", 1), "2026-04-22");
});
