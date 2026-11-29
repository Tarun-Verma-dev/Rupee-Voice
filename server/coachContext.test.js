import assert from "node:assert/strict";
import test from "node:test";
import {
  summarizeCoachContext,
  validateCoachRequest,
} from "./coachContext.js";

test("summarizes current month spending without returning the full transaction list", () => {
  assert.deepEqual(
    summarizeCoachContext(
      [
        { date: "2026-04-02", amount: 25, category: "Food & drink" },
        { date: "2026-04-03", amount: 300, category: "Groceries" },
        { date: "2026-03-30", amount: 999, category: "Bills" },
      ],
      [
        {
          name: "Internet",
          amount: 899,
          dueDate: "2026-04-28",
          recurring: true,
        },
      ],
      "2026-04-15"
    ),
    {
      month: "2026-04",
      expenseCount: 2,
      monthlyTotal: 325,
      categoryTotals: {
        "Food & drink": 25,
        Groceries: 300,
      },
      upcomingPayments: [
        {
          name: "Internet",
          amount: 899,
          dueDate: "2026-04-28",
          recurring: true,
        },
      ],
    }
  );
});

test("validates the question and constrains AI context fields", () => {
  assert.deepEqual(validateCoachRequest({ message: "  hello  " }), {
    message: "hello",
    language: "en-IN",
    expenses: [],
    payments: [],
  });
  assert.deepEqual(validateCoachRequest({ message: "" }), {
    error: "Enter a question for the AI Coach.",
  });
  assert.deepEqual(
    validateCoachRequest({ message: "x".repeat(1001) }),
    { error: "Question must be 1,000 characters or fewer." }
  );
});
