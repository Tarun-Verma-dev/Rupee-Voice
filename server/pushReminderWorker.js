import "dotenv/config";
import mongoose from "mongoose";
import { pathToFileURL } from "node:url";
import { PushDelivery, PushDevice } from "./models.js";
import { getScheduledPushReminders } from "./pushNotifications.js";

const EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send";
const DELIVERY_RETENTION_DAYS = 90;
const DELIVERY_LEASE_MS = 10 * 60 * 1000;
const MAX_DELIVERY_ATTEMPTS = 10;

async function claimDelivery(deliveryKey, now) {
  try {
    return await PushDelivery.findOneAndUpdate(
      {
        deliveryKey,
        status: { $nin: ["sent", "failed"] },
        $or: [{ leaseUntil: null }, { leaseUntil: { $lte: now } }],
      },
      {
        $set: {
          status: "sending",
          leaseUntil: new Date(now.getTime() + DELIVERY_LEASE_MS),
          expiresAt: new Date(
            now.getTime() + DELIVERY_RETENTION_DAYS * 24 * 60 * 60 * 1000
          ),
        },
        $setOnInsert: { deliveryKey },
        $inc: { attempts: 1 },
      },
      { upsert: true, new: true, runValidators: true }
    );
  } catch (error) {
    if (error?.code === 11000) return null;
    throw error;
  }
}

async function releaseDeliveries(deliveries, error) {
  await Promise.all(
    deliveries.map(({ delivery }) =>
      PushDelivery.updateOne(
        { _id: delivery._id, status: "sending" },
        {
          $set: {
            status:
              delivery.attempts >= MAX_DELIVERY_ATTEMPTS ? "failed" : "pending",
            leaseUntil: new Date(),
            lastError: String(error.message ?? error).slice(0, 300),
          },
        }
      )
    )
  );
}

function createExpoMessage(device, reminder) {
  return {
    to: device.expoPushToken,
    title: reminder.title,
    body: reminder.body,
    sound: "default",
    priority: "high",
    channelId: "payment-reminders",
    data: {
      speech: reminder.speech,
      language: device.language,
      kind: reminder.kind,
    },
  };
}

async function sendBatch(batch, fetchImpl) {
  const headers = { "content-type": "application/json" };
  if (process.env.EXPO_ACCESS_TOKEN) {
    headers.authorization = `Bearer ${process.env.EXPO_ACCESS_TOKEN}`;
  }

  let response;
  try {
    response = await fetchImpl(EXPO_PUSH_URL, {
      method: "POST",
      headers,
      body: JSON.stringify(batch.map((item) => item.message)),
      signal: AbortSignal.timeout(20_000),
    });
  } catch (error) {
    await releaseDeliveries(batch, error);
    throw error;
  }

  const result = await response.json().catch(() => null);
  if (!response.ok || !Array.isArray(result?.data)) {
    const error = new Error(
      `Expo Push returned HTTP ${response.status} with an invalid response.`
    );
    await releaseDeliveries(batch, error);
    throw error;
  }

  let accepted = 0;
  for (const [index, ticket] of result.data.entries()) {
    const item = batch[index];
    if (ticket?.status === "ok") {
      accepted += 1;
      await PushDelivery.updateOne(
        { _id: item.delivery._id, status: "sending" },
        {
          $set: {
            status: "sent",
            ticketId: ticket.id ?? null,
            leaseUntil: null,
            lastError: null,
          },
        }
      );
      continue;
    }

    const errorMessage =
      ticket?.message ??
      ticket?.details?.error ??
      "Expo Push rejected the notification.";
    if (ticket?.details?.error === "DeviceNotRegistered") {
      await PushDevice.updateOne(
        { _id: item.device._id, expoPushToken: item.device.expoPushToken },
        { $set: { enabled: false } }
      );
    }
    await PushDelivery.updateOne(
      { _id: item.delivery._id, status: "sending" },
      {
        $set: {
          status:
            item.delivery.attempts >= MAX_DELIVERY_ATTEMPTS
              ? "failed"
              : "pending",
          leaseUntil: new Date(),
          lastError: String(errorMessage).slice(0, 300),
        },
      }
    );
  }
  return accepted;
}

export async function dispatchDueReminders({
  now = new Date(),
  fetchImpl = fetch,
} = {}) {
  const devices = await PushDevice.find({
    enabled: true,
    expoPushToken: { $type: "string" },
  }).lean();
  const batch = [];
  let dueCount = 0;

  for (const device of devices) {
    for (const reminder of getScheduledPushReminders(device, now)) {
      dueCount += 1;
      const delivery = await claimDelivery(
        `${device.deviceId}:${reminder.id}`,
        now
      );
      if (!delivery) continue;
      if (delivery.attempts > MAX_DELIVERY_ATTEMPTS) {
        await PushDelivery.updateOne(
          { _id: delivery._id },
          {
            $set: {
              status: "failed",
              leaseUntil: null,
              lastError: "Maximum delivery attempts reached.",
            },
          }
        );
        continue;
      }
      batch.push({
        device,
        reminder,
        delivery,
        message: createExpoMessage(device, reminder),
      });
    }
  }

  let accepted = 0;
  for (let start = 0; start < batch.length; start += 100) {
    accepted += await sendBatch(batch.slice(start, start + 100), fetchImpl);
  }
  return {
    devices: devices.length,
    due: dueCount,
    attempted: batch.length,
    accepted,
  };
}

async function main() {
  if (!process.env.MONGODB_URI) {
    throw new Error("MONGODB_URI is required to dispatch remote reminders.");
  }
  await mongoose.connect(process.env.MONGODB_URI, {
    serverSelectionTimeoutMS: 10_000,
  });
  try {
    const result = await dispatchDueReminders();
    console.log(
      `Remote reminder dispatch complete: ${result.accepted} accepted, ${result.due} due, ${result.devices} devices checked.`
    );
  } finally {
    await mongoose.disconnect();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error("Remote reminder dispatch failed:", error.message);
    process.exitCode = 1;
  });
}
