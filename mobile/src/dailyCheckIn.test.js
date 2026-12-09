import assert from "node:assert/strict";
import test from "node:test";
import {
  getDailyCheckInPrompt,
  upsertDailyCheckIn,
} from "./dailyCheckIn.js";

test("provides all four localized prompts with typed-answer hints", () => {
  for (const language of ["en-IN", "hi-IN"]) {
    for (let step = 0; step < 4; step += 1) {
      const prompt = getDailyCheckInPrompt(step, language);
      assert.equal(typeof prompt.question, "string");
      assert.equal(typeof prompt.placeholder, "string");
      assert.ok(prompt.placeholder.length > 0);
    }
  }
  assert.match(getDailyCheckInPrompt(0, "en-IN").question, /day/i);
  assert.match(getDailyCheckInPrompt(1, "hi-IN").question, /खर्च/);
  assert.match(getDailyCheckInPrompt(2, "en-IN").question, /month/i);
  assert.match(getDailyCheckInPrompt(3, "hi-IN").question, /बिल/);
});

test("returns no prompt for a step outside the check-in flow", () => {
  assert.equal(getDailyCheckInPrompt(-1), null);
  assert.equal(getDailyCheckInPrompt(4), null);
});

test("upserts today's check-in and keeps history ordered by date", () => {
  const yesterday = { date: "2026-12-08", answers: { day: "Yesterday" } };
  const today = { date: "2026-12-09", answers: { day: "First note" } };
  const updatedToday = { date: "2026-12-09", answers: { day: "Updated note" } };

  assert.deepEqual(
    upsertDailyCheckIn([yesterday, today], updatedToday),
    [updatedToday, yesterday]
  );
});

test("rejects malformed check-in collections and records", () => {
  assert.throws(() => upsertDailyCheckIn(null, { date: "2026-12-09" }), TypeError);
  assert.throws(() => upsertDailyCheckIn([], {}), TypeError);
  assert.throws(
    () => upsertDailyCheckIn([null], { date: "2026-12-09" }),
    TypeError
  );
});
