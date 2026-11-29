import assert from "node:assert/strict";
import test from "node:test";
import {
  buildCsv,
  findSpendingLeaks,
  getCategoryBudgetWarnings,
  getMonthlySpendAnswer,
} from "./extras.js";

test("finds small repeated spends in the selected month only", () => {
  const leaks = findSpendingLeaks(
    [
      { item: "Chai", amount: 20, date: "2026-04-01" },
      { item: "chai", amount: 25, date: "2026-04-02" },
      { item: "CHAI", amount: 30, date: "2026-04-03" },
      { item: "Snacks", amount: 220, date: "2026-04-03" },
      { item: "Chai", amount: 20, date: "2026-03-31" },
    ],
    "2026-04"
  );

  assert.deepEqual(leaks, [
    { name: "Chai", count: 3, total: 75, average: 25 },
  ]);
});

test("answers English and Hinglish monthly spend questions", () => {
  const expenses = [
    { amount: 100, date: "2026-04-02" },
    { amount: 20, date: "2026-03-30" },
  ];

  assert.equal(
    getMonthlySpendAnswer(
      "is mahine kitna kharcha hua?",
      expenses,
      "2026-04-15",
      "hi-IN"
    ).total,
    100
  );
  assert.match(
    getMonthlySpendAnswer("how much did I spend this month", expenses, "2026-04-15")
      .text,
    /₹100/
  );
  assert.equal(
    getMonthlySpendAnswer("how much did I spend yesterday", expenses, "2026-04-15"),
    null
  );
});

test("warns at 80 percent and at the full category budget", () => {
  assert.deepEqual(
    getCategoryBudgetWarnings(
      { Groceries: 1000, Transport: 500, Health: 300 },
      { Groceries: 800, Transport: 550, Health: 100 }
    ),
    [
      {
        category: "Transport",
        budget: 500,
        spent: 550,
        percent: 110,
        status: "reached",
      },
      {
        category: "Groceries",
        budget: 1000,
        spent: 800,
        percent: 80,
        status: "near",
      },
    ]
  );
});

test("exports expenses and payments as escaped CSV", () => {
  assert.equal(
    buildCsv(
      [{ date: "2026-04-02", item: 'Tea, "large"', amount: 25, category: "Food" }],
      [{ name: "Home EMI", amount: 8000, type: "EMI", recurring: true, dueDate: "2026-05-05" }]
    ),
    [
      "record_type,date,name,amount_inr,category,frequency,due_date",
      'expense,2026-04-02,"Tea, ""large""",25,Food,,',
      "payment,,Home EMI,8000,EMI,monthly,2026-05-05",
    ].join("\r\n")
  );
});
