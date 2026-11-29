import assert from "node:assert/strict";
import test from "node:test";
import {
  getScheduledPushReminders,
  hashDeviceSecret,
  isValidSchedulerAuthorization,
  normalizePushSyncRequest,
  secretsMatch,
} from "./pushNotifications.js";

const validPayload = {
  deviceId: "a1b2c3d4-e5f6-4789-8abc-1234567890ab",
  deviceSecret: "a".repeat(64),
  expoPushToken: "ExponentPushToken[abc_123]",
  language: "hi-IN",
  timeZone: "Asia/Kolkata",
  payments: [
    {
      id: "rent-1",
      name: "Rent",
      amount: 12000,
      type: "Rent",
      recurring: false,
      dueDay: null,
      dueDate: "2026-04-18",
    },
  ],
};

test("validates and normalizes a registered device schedule", () => {
  const result = normalizePushSyncRequest(validPayload);

  assert.equal(result.error, undefined);
  assert.equal(result.value.payments[0].amount, 12000);
  assert.equal(result.value.language, "hi-IN");
});

test("rejects malformed credentials, time zones, and payment dates", () => {
  assert.match(
    normalizePushSyncRequest({ ...validPayload, deviceSecret: "short" }).error,
    /credential/
  );
  assert.match(
    normalizePushSyncRequest({ ...validPayload, timeZone: "Not/AZone" }).error,
    /time zone/
  );
  assert.match(
    normalizePushSyncRequest({
      ...validPayload,
      payments: [{ ...validPayload.payments[0], dueDate: "2026-02-31" }],
    }).error,
    /payment entries/
  );
});

test("hashes device credentials and compares them without timing-sensitive equality", () => {
  const hash = hashDeviceSecret(validPayload.deviceSecret);

  assert.equal(hash.length, 64);
  assert.equal(secretsMatch(hash, hashDeviceSecret(validPayload.deviceSecret)), true);
  assert.equal(secretsMatch(hash, hashDeviceSecret("b".repeat(64))), false);
  assert.equal(secretsMatch(hash, "bad"), false);
});

test("accepts only the configured bearer secret for the external scheduler", () => {
  const secret = "c".repeat(64);

  assert.equal(isValidSchedulerAuthorization(`Bearer ${secret}`, secret), true);
  assert.equal(
    isValidSchedulerAuthorization(`Bearer ${"d".repeat(64)}`, secret),
    false
  );
  assert.equal(isValidSchedulerAuthorization(secret, secret), false);
  assert.equal(isValidSchedulerAuthorization(`Bearer ${secret}`, ""), false);
});

test("dispatches due reminders in the device time zone and selected language", () => {
  const device = {
    timeZone: "Asia/Kolkata",
    language: "hi-IN",
    payments: validPayload.payments,
  };

  const reminders = getScheduledPushReminders(
    device,
    new Date("2026-04-15T03:32:00.000Z")
  );
  assert.equal(reminders.length, 1);
  assert.equal(reminders[0].kind, "payment");
  assert.match(reminders[0].speech, /राशि/);
  assert.equal(
    getScheduledPushReminders(device, new Date("2026-04-15T03:40:00.000Z"))
      .length,
    1
  );
  assert.deepEqual(
    getScheduledPushReminders(device, new Date("2026-04-15T03:46:00.000Z")),
    []
  );
});
