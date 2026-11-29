import assert from "node:assert/strict";
import test from "node:test";
import { getDueReminders } from "./reminders.js";

test("reminds three days, one day, and on the due date", () => {
  const payment = {
    id: "rent-1",
    name: "Rent",
    amount: 12000,
    recurring: false,
    dueDate: "2026-04-18",
  };

  assert.match(getDueReminders([payment], "2026-04-15")[0].body, /due in 3 days/);
  assert.match(getDueReminders([payment], "2026-04-17")[0].body, /due in 1 day/);
  assert.match(getDueReminders([payment], "2026-04-18")[0].body, /due today/);
  assert.deepEqual(getDueReminders([payment], "2026-04-16"), []);
});

test("speaks full payment details and exact due date in English and Hindi", () => {
  const payment = {
    id: "phone-1",
    name: "Phone bill",
    amount: 2000,
    recurring: false,
    dueDate: "2026-12-02",
  };

  const englishReminder = getDueReminders([payment], "2026-12-02", "en-IN")[0];
  assert.match(englishReminder.speech, /Phone bill/);
  assert.match(englishReminder.speech, /2,000 rupees/);
  assert.match(englishReminder.speech, /2 December 2026/);

  const hindiReminder = getDueReminders([payment], "2026-12-02", "hi-IN")[0];
  assert.match(hindiReminder.speech, /Phone bill/);
  assert.match(hindiReminder.speech, /2,000 रुपये/);
  assert.match(hindiReminder.speech, /2 दिसंबर 2026/);
});

test("advances monthly recurring bills to their next due date", () => {
  const payment = {
    id: "emi-1",
    name: "Home EMI",
    amount: 8000,
    recurring: true,
    dueDay: 5,
    dueDate: "2026-04-05",
  };

  assert.equal(getDueReminders([payment], "2026-05-02")[0].dueDate, "2026-05-05");
  assert.equal(getDueReminders([payment], "2026-05-02")[0].kind, "payment");
});

test("adds a month-end reminder during the final three calendar days", () => {
  const reminders = getDueReminders([], "2026-04-30");

  assert.equal(reminders.length, 1);
  assert.equal(reminders[0].kind, "month-end");
  assert.match(reminders[0].body, /last day of the month/);
});

test("clamps monthly due days to shorter months", () => {
  const payment = {
    id: "internet-1",
    name: "Internet",
    amount: 899,
    recurring: true,
    dueDay: 31,
    dueDate: "2026-01-31",
  };

  const reminders = getDueReminders([payment], "2026-02-25");
  assert.equal(reminders[0].dueDate, "2026-02-28");
  assert.match(reminders[0].body, /due in 3 days/);
});
