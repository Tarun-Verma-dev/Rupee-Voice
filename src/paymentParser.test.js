import assert from "node:assert/strict";
import test from "node:test";
import { parsePaymentTranscript } from "./paymentParser.js";
import { parseExpenseTranscript } from "./expenseParser.js";

test("parses a one-time recharge with a future due date", () => {
  assert.deepEqual(
    parsePaymentTranscript("recharge 299 on the 28th", "2026-11-26"),
    [
      {
        amount: 299,
        name: "recharge",
        type: "Recharge",
        recurring: false,
        dueDay: null,
        dueDate: "2026-11-28",
      },
    ]
  );
});

test("parses an exact month date from a spoken payment reminder", () => {
  assert.deepEqual(
    parsePaymentTranscript("notify me payment of 2000 on 2nd of Dec", "2026-11-26"),
    [
      {
        amount: 2000,
        name: "Payment",
        type: "Payment",
        recurring: false,
        dueDay: null,
        dueDate: "2026-12-02",
      },
    ]
  );
});

test("rolls a past month date forward to next year when year is omitted", () => {
  assert.equal(
    parsePaymentTranscript("bill 2000 on 2nd of Dec", "2026-12-03")[0].dueDate,
    "2027-12-02"
  );
});

test("keeps an explicitly spoken payment year", () => {
  assert.equal(
    parsePaymentTranscript("payment 2000 on 2nd of Dec 2027", "2026-11-26")[0].dueDate,
    "2027-12-02"
  );
});

test("parses a recurring EMI with Hindi amount words and advances due date", () => {
  assert.deepEqual(
    parsePaymentTranscript("EMI 8 hazaar every month on the 5th", "2026-11-26"),
    [
      {
        amount: 8000,
        name: "EMI",
        type: "EMI",
        recurring: true,
        dueDay: 5,
        dueDate: "2026-12-05",
      },
    ]
  );
});

test("keeps payment phrases out of expense parsing", () => {
  assert.deepEqual(
    parseExpenseTranscript("recharge 299 on the 28th", "2026-11-26"),
    []
  );
});
