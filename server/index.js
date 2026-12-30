import "dotenv/config";
import express from "express";
import multer from "multer";
import mongoose from "mongoose";
import { dispatchDueReminders } from "./pushReminderWorker.js";
import {
  hashDeviceSecret,
  isValidSchedulerAuthorization,
  normalizePushSyncRequest,
} from "./pushNotifications.js";
import { summarizeCoachContext, validateCoachRequest } from "./coachContext.js";
import { Expense, Payment, PushDevice } from "./models.js";
import { decodePcm16MonoWav } from "./wavAudio.js";
import { localDevelopmentCors } from "./cors.js";

const app = express();
const port = Number(process.env.PORT ?? 3001);
const HINDI_EXPENSE_KEYTERMS = [
  "चाय",
  "chai",
  "पर",
  "रुपये",
  "सब्ज़ी",
  "किराना",
  "दूध",
  "नाश्ता",
  "किराया",
  "ऑटो",
  "पेट्रोल",
  "रिचार्ज",
  "ईएमआई",
];
const audioUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
});

function waitForExistingApi() {
  return new Promise((resolve) => {
    const keepAlive = setInterval(() => {}, 60_000);
    const stopWaiting = () => {
      clearInterval(keepAlive);
      process.removeListener("SIGINT", stopWaiting);
      process.removeListener("SIGTERM", stopWaiting);
      resolve();
    };
    process.once("SIGINT", stopWaiting);
    process.once("SIGTERM", stopWaiting);
  });
}

app.use(localDevelopmentCors);
app.use(express.json({ limit: "512kb" }));

app.post(
  "/api/transcribe",
  audioUpload.single("file"),
  async (request, response) => {
    const apiKey = process.env.SARVAM_API_KEY;
    if (!apiKey) {
      response.status(503).json({
        error: "Sarvam transcription isn't configured. Add SARVAM_API_KEY to your local .env file and restart the API.",
      });
      return;
    }

    const audioFile = request.file;
    if (!audioFile?.buffer?.length) {
      response.status(400).json({ error: "Choose a non-empty audio recording." });
      return;
    }

    if (
      audioFile.mimetype === "audio/wav" ||
      audioFile.originalname.toLowerCase().endsWith(".wav")
    ) {
      try {
        decodePcm16MonoWav(audioFile.buffer);
      } catch (error) {
        response.status(400).json({
          error: error instanceof Error ? error.message : "Invalid WAV recording.",
        });
        return;
      }
    }

    try {
      const form = new FormData();
      form.set(
        "file",
        new Blob([audioFile.buffer], { type: audioFile.mimetype }),
        audioFile.originalname
      );
      const model = process.env.SARVAM_STT_MODEL ?? "saaras:v4";
      form.set("model", model);
      form.set("mode", "codemix");
      const requestedLanguage = request.query.language;
      if (
        (requestedLanguage === "hi-IN" || requestedLanguage === "auto") &&
        model === "saaras:v4"
      ) {
        form.set("keyterms", JSON.stringify(HINDI_EXPENSE_KEYTERMS));
      }
      form.set(
        "language_code",
        requestedLanguage === "hi-IN" || requestedLanguage === "en-IN"
          ? requestedLanguage
          : "unknown"
      );

      const sarvamResponse = await fetch(
        "https://api.sarvam.ai/speech-to-text",
        {
          method: "POST",
          headers: { "api-subscription-key": apiKey },
          body: form,
          signal: AbortSignal.timeout(45_000),
        }
      );
      const result = await sarvamResponse.json();
      if (!sarvamResponse.ok) {
        console.error("Sarvam transcription returned status:", sarvamResponse.status);
        response.status(sarvamResponse.status === 429 ? 429 : 502).json({
          error:
            sarvamResponse.status === 429
              ? "Sarvam's transcription quota or rate limit was reached. Check your Sarvam account and try again later."
              : result?.error?.message ??
                "Sarvam couldn't transcribe this recording. Check the API key and try again.",
        });
        return;
      }

      if (typeof result?.transcript !== "string" || !result.transcript.trim()) {
        response.status(422).json({
          error: "No words were recognized. Try speaking closer to the microphone.",
        });
        return;
      }

      response.json({
        transcript: result.transcript.trim(),
        languageCode:
          typeof result.language_code === "string"
            ? result.language_code
            : null,
      });
    } catch (error) {
      console.error(
        "Sarvam transcription request failed:",
        error instanceof Error ? error.message : error
      );
      response.status(
        error instanceof Error && error.name === "TimeoutError" ? 504 : 502
      ).json({
        error:
          error instanceof Error && error.name === "TimeoutError"
            ? "Sarvam transcription took too long. Try a shorter recording."
            : "Couldn't reach Sarvam transcription. Check your internet connection and try again.",
      });
    }
  }
);

function requireDatabase(_request, response, next) {
  if (mongoose.connection.readyState !== 1) {
    response.status(503).json({
      error: "MongoDB is not connected. Configure MONGODB_URI and restart the API.",
    });
    return;
  }
  next();
}

app.get("/api/coach/health", (_request, response) => {
  response.json({
    status: "ok",
    service: "rupee-api-v4",
    aiProvider: "gemini",
    transcriptionProvider: "sarvam",
    model: process.env.GEMINI_MODEL ?? "gemini-3.5-flash-lite",
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    sarvamConfigured: Boolean(process.env.SARVAM_API_KEY),
  });
});

app.post("/api/coach", async (request, response) => {
  const parsed = validateCoachRequest(request.body);
  if ("error" in parsed) {
    response.status(400).json({ error: parsed.error });
    return;
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    response.status(503).json({
      error: "Gemini isn't configured. Add GEMINI_API_KEY to your local .env file and restart the API.",
    });
    return;
  }

  const context = summarizeCoachContext(
    parsed.expenses,
    parsed.payments
  );
  const languageInstructionMap = {
    "hi-IN":
      "Answer in clear, natural Hindi. Keep it brief and friendly. Use only the supplied financial summary; do not invent facts or provide professional investment, tax, or legal advice.",
    hinglish:
      "Answer in natural, friendly Hinglish (Hindi-English mix matching the user's style, using simple Romanized Hindi + English words). Keep it brief. Use only the supplied financial summary; do not invent facts or provide professional investment, tax, or legal advice.",
    auto: "Detect the user's language (English, Hindi, or Hinglish) from their message and answer in that exact same language and style. Keep it brief and friendly. Use only the supplied financial summary; do not invent facts or provide professional investment, tax, or legal advice.",
    "en-IN":
      "Answer in clear, friendly English. Keep it brief. Use only the supplied financial summary; do not invent facts or provide professional investment, tax, or legal advice.",
  };
  const languageInstructions =
    languageInstructionMap[parsed.language] ?? languageInstructionMap["en-IN"];

  try {
    const model = process.env.GEMINI_MODEL ?? "gemini-3.5-flash-lite";
    const geminiResponse = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-goog-api-key": apiKey,
        },
        signal: AbortSignal.timeout(60_000),
        body: JSON.stringify({
          systemInstruction: {
            parts: [
              {
                text: `${languageInstructions}\n\nThe user is using a personal expense tracker. Here is a compact summary of their current-month expenses and upcoming payments in JSON:\n${JSON.stringify(context)}`,
              },
            ],
          },
          contents: [{ role: "user", parts: [{ text: parsed.message }] }],
          generationConfig: {
            maxOutputTokens: 120,
            temperature: 0.3,
            thinkingConfig: { thinkingLevel: "minimal" },
          },
        }),
      }
    );

    const result = await geminiResponse.json();
    if (!geminiResponse.ok) {
      console.error("Gemini returned status:", geminiResponse.status);
      response.status(geminiResponse.status === 429 ? 429 : 502).json({
        error:
          geminiResponse.status === 429
            ? "Gemini's free-tier quota or rate limit was reached. Check your Google AI Studio limits and try again later."
            : result?.error?.message ??
              "Gemini couldn't answer. Check your API key and model configuration.",
      });
      return;
    }

    const answer = result?.candidates?.[0]?.content?.parts
      ?.map((part) => part.text)
      .filter((text) => typeof text === "string")
      .join("")
      .trim();
    if (!answer) {
      console.error("Gemini returned an empty or invalid chat response.");
      response.status(502).json({ error: "Gemini returned an empty reply." });
      return;
    }

    response.json({ answer });
  } catch (error) {
    console.error("Gemini Coach request failed:", error.message);
    response.status(502).json({
      error:
        error.name === "TimeoutError"
          ? "Gemini took too long to reply. Try again."
          : "Couldn't reach Gemini. Check your internet connection and try again.",
    });
  }
});

app.get("/api/health", (_request, response) => {
  response.json({
    status: "ok",
    database: mongoose.connection.readyState === 1 ? "connected" : "disconnected",
  });
});

app.get("/api/expenses", requireDatabase, async (_request, response, next) => {
  try {
    const expenses = await Expense.find().sort({ date: -1, createdAt: -1 }).lean();
    response.json(expenses);
  } catch (error) {
    next(error);
  }
});

app.post("/api/expenses", requireDatabase, async (request, response, next) => {
  try {
    const expense = await Expense.create(request.body);
    response.status(201).json(expense);
  } catch (error) {
    next(error);
  }
});

app.get("/api/payments", requireDatabase, async (_request, response, next) => {
  try {
    const payments = await Payment.find().sort({ dueDate: 1 }).lean();
    response.json(payments);
  } catch (error) {
    next(error);
  }
});

app.post("/api/payments", requireDatabase, async (request, response, next) => {
  try {
    const payment = await Payment.create(request.body);
    response.status(201).json(payment);
  } catch (error) {
    next(error);
  }
});

app.put(
  "/api/push/devices/:deviceId",
  requireDatabase,
  async (request, response, next) => {
    const parsed = normalizePushSyncRequest(request.body);
    if ("error" in parsed) {
      response.status(400).json({ error: parsed.error });
      return;
    }

    const {
      deviceId,
      deviceSecret,
      expoPushToken,
      language,
      timeZone,
      payments,
    } = parsed.value;
    if (deviceId !== request.params.deviceId) {
      response.status(400).json({ error: "Device ID does not match the request." });
      return;
    }

    try {
      const deviceSecretHash = hashDeviceSecret(deviceSecret);
      const existing = await PushDevice.findOne({ deviceId })
        .select("+deviceSecretHash")
        .lean();
      if (existing && !secretsMatch(existing.deviceSecretHash, deviceSecretHash)) {
        response.status(401).json({ error: "Device authorization failed." });
        return;
      }

      await PushDevice.findOneAndUpdate(
        { deviceId },
        {
          $set: {
            deviceSecretHash,
            expoPushToken,
            language,
            timeZone,
            payments,
            enabled: true,
            lastSyncedAt: new Date(),
          },
        },
        { upsert: true, new: true, runValidators: true }
      );
      response.json({ status: "registered" });
    } catch (error) {
      next(error);
    }
  }
);

app.post("/api/push/dispatch", requireDatabase, async (request, response, next) => {
  const expectedSecret = process.env.PUSH_SCHEDULER_SECRET;
  const authorization = request.get("authorization") ?? "";
  const providedSecret = authorization.match(/^Bearer ([a-f0-9]{64})$/i)?.[1];
  if (!expectedSecret) {
    response.status(503).json({
      error: "Remote reminder scheduler is not configured.",
    });
    return;
  }
  if (!isValidSchedulerAuthorization(authorization, expectedSecret)) {
    response.status(401).json({ error: "Scheduler authorization failed." });
    return;
  }

  try {
    const result = await dispatchDueReminders();
    response.json(result);
  } catch (error) {
    next(error);
  }
});

app.use((error, _request, response, _next) => {
  const status =
    error instanceof multer.MulterError && error.code === "LIMIT_FILE_SIZE"
      ? 413
      : error instanceof multer.MulterError ||
          error instanceof mongoose.Error.ValidationError
        ? 400
        : 500;
  console.error("API request failed:", error.message);
  response.status(status).json({
    error: status === 400 ? "Invalid request data." : "Internal server error.",
  });
});

async function startServer() {
  try {
    const healthResponse = await fetch(`http://127.0.0.1:${port}/api/health`, {
      signal: AbortSignal.timeout(2000),
    });
    const health = healthResponse.ok ? await healthResponse.json() : null;
    if (health?.status === "ok" && health?.service === "rupee-api-v4") {
      console.log(`Reusing the existing Voice Money Coach API on port ${port}.`);
      await waitForExistingApi();
      return;
    }
  } catch {
    // No API is listening yet; start this instance below.
  }

  if (process.env.MONGODB_URI) {
    try {
      await mongoose.connect(process.env.MONGODB_URI, {
        serverSelectionTimeoutMS: 5000,
      });
      console.log("Connected to MongoDB.");
    } catch (error) {
      console.error("Could not connect to MongoDB:", error.message);
    }
  } else {
    console.warn("MONGODB_URI is not configured; database routes are unavailable.");
  }

  const host = process.env.API_HOST ?? "0.0.0.0";
  const server = app.listen(port, host, () => {
    console.log(`Voice Money Coach API listening at http://${host}:${port}`);
  });
  server.on("error", async (error) => {
    if (error.code === "EADDRINUSE") {
      try {
        const healthResponse = await fetch(`http://127.0.0.1:${port}/api/health`, {
          signal: AbortSignal.timeout(2000),
        });
        const health = healthResponse.ok ? await healthResponse.json() : null;
        if (health?.status === "ok" && health?.service === "rupee-api-v4") {
          console.log(`Reusing the existing Voice Money Coach API on port ${port}.`);
          await waitForExistingApi();
          return;
        }
      } catch {
        // Report the port conflict below with the original error.
      }
    }

    console.error(
      "Could not start API server:",
      error.code === "EADDRINUSE"
        ? `Port ${port} is occupied by a different API process. Stop the old server and restart this app.`
        : error.message
    );
    process.exitCode = 1;
  });
}

startServer().catch((error) => {
  console.error("Could not start API server:", error.message);
  process.exitCode = 1;
});
