import assert from "node:assert/strict";
import test from "node:test";
import { getMonthlyDashboardData } from "./dashboardData.js";

test("aggregates the selected month by category and day", () => {
  const result = getMonthlyDashboardData(
    [
      { amount: 20, category: "Food & drink", date: "2026-04-02" },
      { amount: 300, category: "Groceries", date: "2026-04-02" },
      { amount: 120, category: "Transport", date: "2026-04-17" },
      { amount: 900, category: "Bills", date: "2026-03-30" },
    ],
    "2026-04"
  );

  assert.equal(result.total, 440);
  assert.equal(result.daysInMonth, 30);
  assert.equal(result.dailyTotals[1], 320);
  assert.equal(result.dailyTotals[16], 120);
  assert.equal(result.categoryTotals.Groceries, 300);
  assert.equal(result.categoryTotals.Bills, 0);
});

test("places unknown categories in Other and handles an empty month", () => {
  const result = getMonthlyDashboardData(
    [{ amount: 75, category: "Travel", date: "2026-02-28" }],
    "2026-02"
  );

  assert.equal(result.total, 75);
  assert.equal(result.categoryTotals.Other, 75);
  assert.equal(result.dailyTotals.length, 28);
});

test("rejects malformed month keys", () => {
  assert.throws(() => getMonthlyDashboardData([], "2026/04"), /Invalid dashboard month/);
});
