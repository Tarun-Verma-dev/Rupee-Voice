import assert from "node:assert/strict";
import test from "node:test";
import { parseExpenseTranscript } from "./expenseParser.js";

const TODAY = "2026-04-15";

test("parses Hindi number words and infers groceries", () => {
  assert.deepEqual(
    parseExpenseTranscript("chaar sau rupaye ki sabzi", TODAY),
    [
      {
        amount: 400,
        item: "sabzi",
        category: "Groceries",
        date: TODAY,
      },
    ]
  );
});

test("parses dedh sau as 150", () => {
  assert.equal(parseExpenseTranscript("chai pe dedh sau rupaye", TODAY)[0].amount, 150);
});

test("removes the spoken price connector from the expense name", () => {
  assert.deepEqual(parseExpenseTranscript("chai per ₹20", TODAY), [
    {
      amount: 20,
      item: "chai",
      category: "Food & drink",
      date: TODAY,
    },
  ]);
});

test("parses Hindi-script item names, amounts, and Devanagari digits", () => {
  assert.deepEqual(parseExpenseTranscript("चाय पर बीस रुपये", TODAY), [
    {
      amount: 20,
      item: "चाय",
      category: "Food & drink",
      date: TODAY,
    },
  ]);
  assert.deepEqual(parseExpenseTranscript("चाय पर ₹२०", TODAY), [
    {
      amount: 20,
      item: "चाय",
      category: "Food & drink",
      date: TODAY,
    },
  ]);
});

test("parses English numerals and yesterday", () => {
  assert.deepEqual(
    parseExpenseTranscript("Spent 450 on groceries yesterday", TODAY),
    [
      {
        amount: 450,
        item: "groceries",
        category: "Groceries",
        date: "2026-04-14",
      },
    ]
  );
});

test("splits multiple expenses joined by English or Hindi conjunctions", () => {
  const expenses = parseExpenseTranscript(
    "auto 120 and chai 25 aur bus 40",
    TODAY
  );

  assert.deepEqual(
    expenses.map(({ amount, item, category }) => ({ amount, item, category })),
    [
      { amount: 120, item: "auto", category: "Transport" },
      { amount: 25, item: "chai", category: "Food & drink" },
      { amount: 40, item: "bus", category: "Transport" },
    ]
  );
});

test("ignores phrases without a detectable amount", () => {
  assert.deepEqual(parseExpenseTranscript("bought some groceries", TODAY), []);
});
