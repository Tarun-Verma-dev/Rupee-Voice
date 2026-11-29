import mongoose from "mongoose";

const expenseSchema = new mongoose.Schema(
  {
    item: { type: String, required: true, trim: true, maxlength: 120 },
    amount: { type: Number, required: true, min: 0.01 },
    category: {
      type: String,
      enum: [
        "Food & drink",
        "Groceries",
        "Transport",
        "Bills",
        "Shopping",
        "Health",
        "Other",
      ],
      default: "Other",
    },
    date: {
      type: String,
      required: true,
      match: /^\d{4}-\d{2}-\d{2}$/,
    },
  },
  { timestamps: true }
);

const paymentSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    amount: { type: Number, required: true, min: 0.01 },
    type: {
      type: String,
      enum: [
        "EMI",
        "Recharge",
        "Rent",
        "Electricity",
        "Internet",
        "Insurance",
        "Subscription",
        "Bill",
      ],
      default: "Bill",
    },
    recurring: { type: Boolean, default: false },
    dueDay: { type: Number, min: 1, max: 31, default: null },
    dueDate: {
      type: String,
      required: true,
      match: /^\d{4}-\d{2}-\d{2}$/,
    },
  },
  { timestamps: true }
);

const pushPaymentSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, maxlength: 100 },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    amount: { type: Number, required: true, min: 0.01, max: 100_000_000 },
    type: {
      type: String,
      enum: [
        "EMI",
        "Recharge",
        "Rent",
        "Electricity",
        "Internet",
        "Insurance",
        "Subscription",
        "Bill",
      ],
      default: "Bill",
    },
    recurring: { type: Boolean, default: false },
    dueDay: { type: Number, min: 1, max: 31, default: null },
    dueDate: {
      type: String,
      required: true,
      match: /^\d{4}-\d{2}-\d{2}$/,
    },
  },
  { _id: false }
);

const pushDeviceSchema = new mongoose.Schema(
  {
    deviceId: { type: String, required: true, unique: true, maxlength: 36 },
    deviceSecretHash: {
      type: String,
      required: true,
      minlength: 64,
      maxlength: 64,
      select: false,
    },
    expoPushToken: { type: String, required: true, maxlength: 200 },
    language: { type: String, enum: ["hi-IN", "en-IN"], required: true },
    timeZone: { type: String, required: true, maxlength: 100 },
    payments: {
      type: [pushPaymentSchema],
      default: [],
      validate: (payments) => payments.length <= 100,
    },
    enabled: { type: Boolean, default: true },
    lastSyncedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

const pushDeliverySchema = new mongoose.Schema(
  {
    deliveryKey: { type: String, required: true, unique: true, maxlength: 240 },
    status: {
      type: String,
      enum: ["sending", "pending", "sent", "failed"],
      required: true,
    },
    attempts: { type: Number, default: 0, min: 0 },
    leaseUntil: { type: Date, default: null },
    ticketId: { type: String, default: null },
    lastError: { type: String, maxlength: 300, default: null },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true }
);

pushDeliverySchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const Expense = mongoose.model("Expense", expenseSchema);
export const Payment = mongoose.model("Payment", paymentSchema);
export const PushDevice = mongoose.model("PushDevice", pushDeviceSchema);
export const PushDelivery = mongoose.model("PushDelivery", pushDeliverySchema);
