import { createHash, timingSafeEqual } from "node:crypto";
import { getDueReminders } from "../src/reminders.js";

const EXPO_PUSH_TOKEN_PATTERN = /^(Expo|Exponent)PushToken\[[A-Za-z0-9_-]+\]$/;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PAYMENT_TYPES = new Set([
  "EMI",
  "Recharge",
  "Rent",
  "Electricity",
  "Internet",
  "Insurance",
  "Subscription",
  "Bill",
]);

function isCalendarDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const [year, month, day] = value.split("-").map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
}

function normalizePayment(payment) {
  if (!payment || typeof payment !== "object" || Array.isArray(payment)) {
    return null;
  }
  const name = typeof payment.name === "string" ? payment.name.trim() : "";
  const amount = Number(payment.amount);
  const dueDay =
    payment.dueDay == null || payment.dueDay === ""
      ? null
      : Number(payment.dueDay);

  if (
    typeof payment.id !== "string" ||
    !payment.id.trim() ||
    payment.id.length > 100 ||
    !name ||
    name.length > 120 ||
    !Number.isFinite(amount) ||
    amount <= 0 ||
    amount > 100_000_000 ||
    !PAYMENT_TYPES.has(payment.type) ||
    typeof payment.recurring !== "boolean" ||
    (dueDay != null &&
      (!Number.isInteger(dueDay) || dueDay < 1 || dueDay > 31)) ||
    !isCalendarDate(payment.dueDate)
  ) {
    return null;
  }

  return {
    id: payment.id.trim(),
    name,
    amount,
    type: payment.type,
    recurring: payment.recurring,
    dueDay,
    dueDate: payment.dueDate,
  };
}

export function normalizePushSyncRequest(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { error: "Invalid push registration data." };
  }

  if (typeof body.deviceId !== "string" || !UUID_PATTERN.test(body.deviceId)) {
    return { error: "Invalid device ID." };
  }
  if (
    typeof body.deviceSecret !== "string" ||
    !/^[a-f0-9]{64}$/i.test(body.deviceSecret)
  ) {
    return { error: "Invalid device credential." };
  }
  if (
    typeof body.expoPushToken !== "string" ||
    !EXPO_PUSH_TOKEN_PATTERN.test(body.expoPushToken)
  ) {
    return { error: "Invalid Expo push token." };
  }
  if (body.language !== "hi-IN" && body.language !== "en-IN") {
    return { error: "Choose Hindi or English for reminders." };
  }
  if (
    typeof body.timeZone !== "string" ||
    body.timeZone.length > 100 ||
    !body.timeZone.trim()
  ) {
    return { error: "Invalid device time zone." };
  }
  try {
    new Intl.DateTimeFormat("en-IN", { timeZone: body.timeZone }).format();
  } catch {
    return { error: "Invalid device time zone." };
  }
  if (!Array.isArray(body.payments) || body.payments.length > 100) {
    return { error: "A maximum of 100 payments can be synced." };
  }

  const payments = body.payments.map(normalizePayment);
  if (payments.some((payment) => payment === null)) {
    return { error: "One or more payment entries are invalid." };
  }

  return {
    value: {
      deviceId: body.deviceId,
      deviceSecret: body.deviceSecret.toLowerCase(),
      expoPushToken: body.expoPushToken,
      language: body.language,
      timeZone: body.timeZone,
      payments,
    },
  };
}

export function hashDeviceSecret(secret) {
  return createHash("sha256").update(secret, "utf8").digest("hex");
}

export function secretsMatch(left, right) {
  if (
    typeof left !== "string" ||
    typeof right !== "string" ||
    left.length !== 64 ||
    right.length !== 64
  ) {
    return false;
  }
  return timingSafeEqual(Buffer.from(left, "hex"), Buffer.from(right, "hex"));
}

export function isValidSchedulerAuthorization(authorization, expectedSecret) {
  if (
    typeof authorization !== "string" ||
    typeof expectedSecret !== "string" ||
    !/^[a-f0-9]{64}$/i.test(expectedSecret)
  ) {
    return false;
  }
  const providedSecret = authorization.match(/^Bearer ([a-f0-9]{64})$/i)?.[1];
  if (!providedSecret) return false;
  return secretsMatch(
    hashDeviceSecret(providedSecret),
    hashDeviceSecret(expectedSecret)
  );
}

function getLocalDateTime(now, timeZone) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const value = Object.fromEntries(
    parts
      .filter((part) => part.type !== "literal")
      .map((part) => [part.type, part.value])
  );
  return {
    date: `${value.year}-${value.month}-${value.day}`,
    hour: Number(value.hour),
    minute: Number(value.minute),
  };
}

export function getScheduledPushReminders(device, now = new Date()) {
  const local = getLocalDateTime(now, device.timeZone);
  if (local.hour !== 9 || local.minute > 15) return [];
  return getDueReminders(device.payments, local.date, device.language);
}
