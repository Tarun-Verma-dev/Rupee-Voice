import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  CATEGORY_COLORS,
  getMonthlyDashboardData,
} from "./dashboardData.js";
import { getPeriodRange, movePeriod } from "./expenseDates.js";
import { parseExpenseTranscript } from "./expenseParser.js";
import {
  buildCsv,
  findSpendingLeaks,
  getCategoryBudgetWarnings,
  getMonthlySpendAnswer,
} from "./extras.js";
import { parsePaymentTranscript } from "./paymentParser.js";
import { getDueReminders, getNextDueDate } from "./reminders.js";
import {
  configureSpeechUtterance,
  getVoiceForLanguage,
  useSpeechVoices,
} from "./speech.js";
import { translate as t } from "./translations.js";
import "./style.css";

const LANGUAGES = {
  "hi-IN": { label: "हिन्दी", prompt: "हिंदी में बोलें" },
  "en-IN": { label: "English", prompt: "Speak in English" },
};
const CATEGORIES = [
  "Food & drink",
  "Groceries",
  "Transport",
  "Bills",
  "Shopping",
  "Health",
  "Other",
];
const STORAGE_KEY = "voiceMoneyExpenses";
const PAYMENT_STORAGE_KEY = "voiceMoneyPayments";
const BUDGET_STORAGE_KEY = "voiceMoneyMonthlyBudget";
const CATEGORY_BUDGET_STORAGE_KEY = "voiceMoneyCategoryBudgets";
const SPOKEN_REMINDERS_KEY = "voiceMoneySpokenReminders";
const NOTIFIED_REMINDERS_KEY = "voiceMoneyNotifiedReminders";
const EXPENSE_VIEWS = [
  { value: "day", label: "Day" },
  { value: "week", label: "Week" },
  { value: "month", label: "Month" },
];
const PAGE_IDS = new Set(["dashboard", "expenses", "payments", "coach"]);

function currentPageFromHash() {
  const hashPage = window.location.hash.slice(1);
  return PAGE_IDS.has(hashPage) ? hashPage : "dashboard";
}

function formatCurrency(amount) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(amount);
}

function resampleToMono(audioBuffer, targetRate) {
  const sourceRate = audioBuffer.sampleRate;
  const outputLength = Math.ceil((audioBuffer.length * targetRate) / sourceRate);
  const output = new Float32Array(outputLength);
  const channels = Array.from({ length: audioBuffer.numberOfChannels }, (_, index) =>
    audioBuffer.getChannelData(index)
  );

  for (let index = 0; index < outputLength; index += 1) {
    const sourcePosition = (index * sourceRate) / targetRate;
    const leftIndex = Math.min(Math.floor(sourcePosition), audioBuffer.length - 1);
    const rightIndex = Math.min(leftIndex + 1, audioBuffer.length - 1);
    const fraction = sourcePosition - leftIndex;
    let sample = 0;
    for (const channel of channels) {
      sample +=
        channel[leftIndex] * (1 - fraction) + channel[rightIndex] * fraction;
    }
    output[index] = sample / channels.length;
  }

  return output;
}

function encodePcm16Wav(samples, sampleRate) {
  const dataLength = samples.length * 2;
  const buffer = new ArrayBuffer(44 + dataLength);
  const view = new DataView(buffer);
  const writeText = (offset, value) => {
    for (let index = 0; index < value.length; index += 1) {
      view.setUint8(offset + index, value.charCodeAt(index));
    }
  };

  writeText(0, "RIFF");
  view.setUint32(4, 36 + dataLength, true);
  writeText(8, "WAVE");
  writeText(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeText(36, "data");
  view.setUint32(40, dataLength, true);
  for (let index = 0; index < samples.length; index += 1) {
    const sample = Math.max(-1, Math.min(1, samples[index]));
    view.setInt16(
      44 + index * 2,
      sample < 0 ? sample * 32768 : sample * 32767,
      true
    );
  }

  return new Blob([buffer], { type: "audio/wav" });
}

function formatDate(value, options, language = "en-IN") {
  const [year, month, day] = value.split("-").map(Number);
  return new Intl.DateTimeFormat(language, options).format(
    new Date(year, month - 1, day)
  );
}

function formatPeriodLabel(view, range, language) {
  if (view === "day") {
    return formatDate(range.start, {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    }, language);
  }
  if (view === "month") {
    return formatDate(range.start, { month: "long", year: "numeric" }, language);
  }
  return `${formatDate(range.start, { day: "numeric", month: "short" }, language)} – ${formatDate(range.end, { day: "numeric", month: "short", year: "numeric" }, language)}`;
}

function CategoryBudgets({ categoryTotals, language }) {
  const [budgetInputs, setBudgetInputs] = useState({});
  const [budgets, setBudgets] = useState({});
  const [budgetError, setBudgetError] = useState("");

  useEffect(() => {
    try {
      const saved = JSON.parse(
        localStorage.getItem(CATEGORY_BUDGET_STORAGE_KEY) ?? "{}"
      );
      if (!saved || typeof saved !== "object" || Array.isArray(saved)) {
        throw new Error("Saved category budgets are not in the expected format.");
      }
      setBudgets(saved);
      setBudgetInputs(
        Object.fromEntries(
          Object.entries(saved).map(([category, amount]) => [
            category,
            String(amount),
          ])
        )
      );
    } catch (loadError) {
      setBudgetError(
        loadError instanceof Error
          ? `Couldn't load category budgets: ${loadError.message}`
          : "Couldn't load category budgets."
      );
    }
  }, []);

  const warnings = getCategoryBudgetWarnings(budgets, categoryTotals);

  function saveBudgets(event) {
    event.preventDefault();
    const nextBudgets = {};

    for (const [category, value] of Object.entries(budgetInputs)) {
      if (value === "") continue;
      const amount = Number(value);
      if (!Number.isFinite(amount) || amount <= 0) {
        setBudgetError(`Enter a valid budget for ${t(language, category)}.`);
        return;
      }
      nextBudgets[category] = amount;
    }

    try {
      localStorage.setItem(
        CATEGORY_BUDGET_STORAGE_KEY,
        JSON.stringify(nextBudgets)
      );
      setBudgets(nextBudgets);
      setBudgetError("");
    } catch (saveError) {
      setBudgetError(
        saveError instanceof Error
          ? `Couldn't save category budgets: ${saveError.message}`
          : "Couldn't save category budgets."
      );
    }
  }

  return (
    <article className="dashboard-card category-budget-card">
      <div className="dashboard-card-heading">
        <div>
          <h3>{t(language, "Category budgets")}</h3>
          <p>{t(language, "Set a limit for each category")}</p>
        </div>
      </div>
      {warnings.length > 0 && (
        <div className="category-warnings" aria-live="polite">
          {warnings.map((warning) => (
            <p
              className={`category-warning ${warning.status}`}
              key={warning.category}
            >
              <strong>{t(language, warning.category)}</strong>
              <span>
                {warning.status === "reached"
                  ? t(language, "At budget")
                  : t(language, "Near budget")}
                {" · "}
                {warning.percent}%
              </span>
            </p>
          ))}
        </div>
      )}
      <form className="category-budget-form" onSubmit={saveBudgets}>
        {CATEGORIES.map((category) => (
          <label key={category}>
            <span>{t(language, category)}</span>
            <input
              type="number"
              min="1"
              step="100"
              placeholder="₹"
              value={budgetInputs[category] ?? ""}
              onChange={(event) =>
                setBudgetInputs((current) => ({
                  ...current,
                  [category]: event.target.value,
                }))
              }
            />
          </label>
        ))}
        <button type="submit">{t(language, "Save category budgets")}</button>
      </form>
      {budgetError && (
        <p className="error-message" role="alert">
          {budgetError}
        </p>
      )}
    </article>
  );
}

function Dashboard({ expenses, language, hidden }) {
  const [budgetInput, setBudgetInput] = useState("");
  const [budget, setBudget] = useState(null);
  const [budgetError, setBudgetError] = useState("");
  const now = new Date();
  const monthKey = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, "0"),
  ].join("-");
  const monthLabel = new Intl.DateTimeFormat(language, {
    month: "long",
    year: "numeric",
  }).format(now);
  const dashboard = getMonthlyDashboardData(expenses, monthKey);
  const leaks = findSpendingLeaks(expenses, monthKey);
  const categoryEntries = Object.entries(dashboard.categoryTotals)
    .filter(([, amount]) => amount > 0)
    .sort((left, right) => right[1] - left[1]);
  const categoryTotal = categoryEntries.reduce((sum, [, amount]) => sum + amount, 0);
  let accumulated = 0;
  const donutStops =
    categoryTotal > 0
      ? categoryEntries
          .map(([category, amount]) => {
            const start = accumulated;
            accumulated += (amount / categoryTotal) * 100;
            return `${CATEGORY_COLORS[category]} ${start}% ${accumulated}%`;
          })
          .join(", ")
      : "#e9eee9 0% 100%";
  const maxDailySpend = Math.max(...dashboard.dailyTotals, 1);
  const chartWidth = 320;
  const chartHeight = 120;
  const barGap = 2;
  const barWidth =
    (chartWidth - barGap * (dashboard.daysInMonth + 1)) /
    dashboard.daysInMonth;
  const currentMonthSpend = dashboard.total;
  const budgetRatio =
    budget && budget > 0 ? (currentMonthSpend / budget) * 100 : 0;

  useEffect(() => {
    try {
      const savedBudget = localStorage.getItem(BUDGET_STORAGE_KEY);
      if (savedBudget !== null) {
        const parsedBudget = Number(savedBudget);
        if (!Number.isFinite(parsedBudget) || parsedBudget <= 0) {
          throw new Error("The saved monthly budget is invalid.");
        }
        setBudget(parsedBudget);
        setBudgetInput(String(parsedBudget));
      }
    } catch (loadError) {
      setBudgetError(
        loadError instanceof Error
          ? `Couldn't load the monthly budget: ${loadError.message}`
          : "Couldn't load the monthly budget."
      );
    }
  }, []);

  function saveBudget(event) {
    event.preventDefault();
    const nextBudget = Number(budgetInput);
    if (!Number.isFinite(nextBudget) || nextBudget <= 0) {
      setBudgetError("Enter a monthly budget greater than zero.");
      return;
    }

    try {
      localStorage.setItem(BUDGET_STORAGE_KEY, String(nextBudget));
      setBudget(nextBudget);
      setBudgetError("");
    } catch (saveError) {
      setBudgetError(
        saveError instanceof Error
          ? `Couldn't save the monthly budget: ${saveError.message}`
          : "Couldn't save the monthly budget."
      );
    }
  }

  return (
    <section
      className="dashboard-section"
      aria-labelledby="dashboard-heading"
      hidden={hidden}
    >
      <div className="dashboard-title">
        <div>
          <p className="eyebrow">{t(language, "A clearer picture")}</p>
          <h2 id="dashboard-heading">{t(language, "Your dashboard")}</h2>
        </div>
        <span className="dashboard-month">{monthLabel}</span>
      </div>

      <article className="dashboard-card category-card">
        <div className="dashboard-card-heading">
          <div>
            <h3>{t(language, "Where it went")}</h3>
            <p>{t(language, "Spending by category")}</p>
          </div>
          <span className="dashboard-period-tag">THIS MONTH</span>
        </div>
        <div className="category-chart">
          <div
            className="donut-chart"
            role="img"
            aria-label={`Category breakdown, total ${formatCurrency(categoryTotal)}`}
            style={{ background: `conic-gradient(${donutStops})` }}
          >
            <div className="donut-center">
              <span>{t(language, "Total spent")}</span>
              <strong>{formatCurrency(categoryTotal)}</strong>
            </div>
          </div>
          <div className="category-legend">
            {categoryEntries.length > 0 ? (
              categoryEntries.map(([category, amount]) => (
                <div className="legend-row" key={category}>
                  <span
                    className="legend-dot"
                    style={{ backgroundColor: CATEGORY_COLORS[category] }}
                  />
                  <span className="legend-label">{t(language, category)}</span>
                  <strong>{formatCurrency(amount)}</strong>
                </div>
              ))
            ) : (
              <p className="chart-empty">
                {t(language, "Add an expense to see your category breakdown.")}
              </p>
            )}
          </div>
        </div>
      </article>

      <CategoryBudgets
        categoryTotals={dashboard.categoryTotals}
        language={language}
      />

      <article className="dashboard-card leak-card">
        <div className="dashboard-card-heading">
          <div>
            <h3>{t(language, "Small repeated spends")}</h3>
            <p>{t(language, "Under ₹200, at least 3 times this month")}</p>
          </div>
          <span className="dashboard-period-tag">{t(language, "This month")}</span>
        </div>
        {leaks.length > 0 ? (
          <div className="leak-list">
            {leaks.map((leak) => (
              <div className="leak-row" key={leak.name.toLowerCase()}>
                <div>
                  <strong>{leak.name}</strong>
                  <span>
                    {leak.count}× · {formatCurrency(leak.average)} {t(language, "average")}
                  </span>
                </div>
                <strong>{formatCurrency(leak.total)}</strong>
              </div>
            ))}
          </div>
        ) : (
          <p className="chart-empty">{t(language, "No repeat leaks found yet.")}</p>
        )}
      </article>

      <article className="dashboard-card bar-card">
        <div className="dashboard-card-heading">
          <div>
            <h3>{t(language, "Daily spending")}</h3>
            <p>{t(language, "Each bar is one day")}</p>
          </div>
          <span className="bar-legend">
            <span />
            {t(language, "Spend")}
          </span>
        </div>
        <div className="bar-chart-wrap">
          <svg
            className="bar-chart"
            viewBox={`0 0 ${chartWidth} ${chartHeight + 20}`}
            role="img"
            aria-label={`Daily spending chart for ${monthLabel}`}
          >
            <line
              x1="0"
              y1={chartHeight}
              x2={chartWidth}
              y2={chartHeight}
              stroke="#e8ede7"
              strokeWidth="1"
            />
            {dashboard.dailyTotals.map((amount, index) => {
              const height = (amount / maxDailySpend) * (chartHeight - 8);
              const x = barGap + index * (barWidth + barGap);
              const y = chartHeight - height;
              return (
                <g key={index}>
                  <title>
                    {index + 1}: {formatCurrency(amount)}
                  </title>
                  <rect
                    x={x}
                    y={y}
                    width={Math.max(barWidth, 2)}
                    height={Math.max(height, 2)}
                    rx="2"
                    fill={amount > 0 ? "#43825c" : "#e8ede7"}
                  />
                  {(index === 0 ||
                    (index + 1) % 5 === 0 ||
                    index === dashboard.dailyTotals.length - 1) && (
                    <text
                      x={x + barWidth / 2}
                      y={chartHeight + 14}
                      textAnchor="middle"
                      fill="#89948c"
                      fontSize="8"
                    >
                      {index + 1}
                    </text>
                  )}
                </g>
              );
            }, language)}
          </svg>
        </div>
      </article>

      <article className="dashboard-card budget-card">
        <div className="dashboard-card-heading">
          <div>
            <h3>{t(language, "Spend vs budget")}</h3>
            <p>{t(language, "Your monthly spending target")}</p>
          </div>
          <span className="budget-symbol" aria-hidden="true">
            ₹
          </span>
        </div>
        {budget ? (
          <>
            <div className="budget-numbers">
              <span>
                <strong>{formatCurrency(currentMonthSpend)}</strong>{" "}
                {t(language, "Spent").toLowerCase()}
              </span>
              <span>of {formatCurrency(budget)}</span>
            </div>
            <div
              className="budget-track"
              role="progressbar"
              aria-label="Monthly budget used"
              aria-valuemin="0"
              aria-valuemax="100"
              aria-valuenow={Math.min(Math.round(budgetRatio), 100)}
            >
              <span
                className={budgetRatio > 100 ? "over-budget" : ""}
                style={{ width: `${Math.min(budgetRatio, 100)}%` }}
              />
            </div>
            <p className="budget-caption">
              {budgetRatio > 100
                ? `${formatCurrency(currentMonthSpend - budget)} over your target`
                : `${formatCurrency(budget - currentMonthSpend)} left this month`}
            </p>
            <form className="budget-form compact" onSubmit={saveBudget}>
              <label>
                <span>{t(language, "Update monthly target")}</span>
                <input
                  type="number"
                  min="1"
                  step="100"
                  value={budgetInput}
                  onChange={(event) => setBudgetInput(event.target.value)}
                />
              </label>
              <button type="submit">{t(language, "Update")}</button>
            </form>
          </>
        ) : (
          <form className="budget-form" onSubmit={saveBudget}>
            <label>
              <span>{t(language, "Set a monthly spending target")}</span>
              <input
                type="number"
                min="1"
                step="100"
                placeholder="e.g. 20000"
                value={budgetInput}
                onChange={(event) => setBudgetInput(event.target.value)}
              />
            </label>
            <button type="submit">{t(language, "Set budget")}</button>
          </form>
        )}
        {budgetError && (
          <p className="error-message" role="alert">
            {budgetError}
          </p>
        )}
      </article>
    </section>
  );
}

function AiCoach({ expenses, payments, language }) {
  const speechVoices = useSpeechVoices();
  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [error, setError] = useState("");
  const recognitionRef = useRef(null);

  useEffect(() => {
    return () => recognitionRef.current?.abort();
  }, []);

  function startVoiceQuestion() {
    const SpeechRecognition =
      window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setError("Voice input isn't supported in this browser. You can type your question instead.");
      return;
    }

    setError("");
    const recognition = new SpeechRecognition();
    recognition.lang = language;
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.onstart = () => setIsListening(true);
    recognition.onresult = (event) => {
      const spokenQuestion = event.results[0]?.[0]?.transcript?.trim();
      if (spokenQuestion) {
        setQuestion((current) =>
          [current.trim(), spokenQuestion].filter(Boolean).join(" ")
        );
      }
    };
    recognition.onerror = (event) => {
      setIsListening(false);
      if (event.error === "not-allowed" || event.error === "service-not-allowed") {
        setError("Microphone access is blocked. Allow it in your browser settings.");
      } else if (event.error !== "no-speech" && event.error !== "aborted") {
        setError("Voice input stopped unexpectedly. Please try again.");
      }
    };
    recognition.onend = () => setIsListening(false);
    recognitionRef.current = recognition;

    try {
      recognition.start();
    } catch (startError) {
      setIsListening(false);
      setError(
        startError instanceof Error
          ? `Couldn't start voice input: ${startError.message}`
          : "Couldn't start voice input."
      );
    }
  }

  async function submitQuestion(event) {
    event.preventDefault();
    const message = question.trim();
    if (!message || isLoading) return;

    setQuestion("");
    setError("");
    setMessages((current) => [...current, { role: "user", content: message }]);
    setIsLoading(true);

    try {
      const response = await fetch("/api/coach", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ message, language, expenses, payments }),
      });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(
          result?.error ?? `AI request failed with status ${response.status}.`
        );
      }
      if (typeof result?.answer !== "string" || !result.answer.trim()) {
        throw new Error("The AI returned an empty reply.");
      }

      const answer = result.answer.trim();
      setMessages((current) => [...current, { role: "assistant", content: answer }]);
      if (
        "speechSynthesis" in window &&
        "SpeechSynthesisUtterance" in window
      ) {
        const utterance = new SpeechSynthesisUtterance(answer);
        configureSpeechUtterance(
          utterance,
          language,
          speechVoices
        );
        utterance.onerror = () => {
          setError("The reply appeared, but speech playback failed.");
        };
        window.speechSynthesis.speak(utterance);
      } else {
        setError("The reply appeared, but speech playback isn't supported in this browser.");
      }
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Couldn't reach the AI Coach."
      );
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <section className="coach-page" aria-labelledby="coach-heading">
      <header className="coach-header">
        <p className="eyebrow">{t(language, "AI Coach")}</p>
        <h1 id="coach-heading">{t(language, "Ask about your spending")}</h1>
        <p>{t(language, "Your answer will be spoken aloud.")}</p>
      </header>

      <div className="coach-conversation" aria-live="polite">
        {messages.length === 0 ? (
          <div className="coach-empty">
            <span className="coach-mark" aria-hidden="true">₹</span>
            <strong>{t(language, "Start typing or ask by voice")}</strong>
            <p>{t(language, "Type a question or use the mic")}</p>
            <div className="coach-suggestions">
              <button
                type="button"
                onClick={() => setQuestion("Is mahine kitna kharcha hua?")}
              >
                “Is mahine kitna kharcha hua?”
              </button>
              <button
                type="button"
                onClick={() => setQuestion("Which category did I spend most on this month?")}
              >
                “Which category did I spend most on?”
              </button>
            </div>
          </div>
        ) : (
          messages.map((entry, index) => (
            <article
              className={`chat-message ${entry.role}`}
              key={`${entry.role}-${index}`}
            >
              <span>{entry.role === "assistant" ? "Rupee" : t(language, "You")}</span>
              <p>{entry.content}</p>
              {entry.role === "assistant" && (
                <button
                  type="button"
                  className="speak-again"
                  onClick={() => {
                    if (
                      "speechSynthesis" in window &&
                      "SpeechSynthesisUtterance" in window
                    ) {
                      const utterance = new SpeechSynthesisUtterance(entry.content);
                      configureSpeechUtterance(
                        utterance,
                        language,
                        speechVoices
                      );
                      window.speechSynthesis.speak(utterance);
                    }
                  }}
                >
                  {t(language, "Hear reminder")}
                </button>
              )}
            </article>
          ))
        )}
        {isLoading && (
          <p className="coach-loading" role="status">
            {t(language, "Thinking…")}
          </p>
        )}
      </div>

      {error && (
        <p className="error-message coach-error" role="alert">
          {error}
        </p>
      )}

      <form className="coach-form" onSubmit={submitQuestion}>
        <button
          className={`coach-mic${isListening ? " is-listening" : ""}`}
          type="button"
          onClick={startVoiceQuestion}
          aria-label={t(language, "Speak question")}
          disabled={isLoading || isListening}
        >
          <MicrophoneIcon active={isListening} />
        </button>
        <label className="sr-only" htmlFor="coach-question">
          {t(language, "Type a question or use the mic")}
        </label>
        <input
          id="coach-question"
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          placeholder={
            isListening
              ? t(language, "Listening to your question")
              : t(language, "Type a question or use the mic")
          }
          maxLength={1000}
          disabled={isLoading}
        />
        <button
          className="coach-send"
          type="submit"
          disabled={isLoading || !question.trim()}
        >
          {isLoading ? "…" : "↑"}
          <span className="sr-only">{t(language, "Ask Rupee")}</span>
        </button>
      </form>
    </section>
  );
}

function MicrophoneIcon({ active = false }) {
  return (
    <svg
      aria-hidden="true"
      className="mic-icon"
      viewBox="0 0 32 32"
      fill="none"
    >
      <rect
        x="11"
        y="4"
        width="10"
        height="17"
        rx="5"
        stroke="currentColor"
        strokeWidth="2"
      />
      <path
        d="M7.5 15.5v1a8.5 8.5 0 0 0 17 0v-1M16 25v4m-5 0h10"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      {active && <circle cx="25" cy="7" r="3" fill="currentColor" />}
    </svg>
  );
}

function App() {
  const speechVoices = useSpeechVoices();
  const [language, setLanguage] = useState("hi-IN");
  const [activePage, setActivePage] = useState(currentPageFromHash);
  const [isListening, setIsListening] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [interimTranscript, setInterimTranscript] = useState("");
  const [error, setError] = useState("");
  const [manualEntry, setManualEntry] = useState("");
  const [drafts, setDrafts] = useState([]);
  const [paymentDrafts, setPaymentDrafts] = useState([]);
  const [savedMessage, setSavedMessage] = useState("");
  const [spokenAnswer, setSpokenAnswer] = useState("");
  const [isLocalRecording, setIsLocalRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [canUseLocalTranscription, setCanUseLocalTranscription] = useState(false);
  const [expenses, setExpenses] = useState([]);
  const [payments, setPayments] = useState([]);
  const [notificationPermission, setNotificationPermission] = useState(() =>
    typeof Notification === "undefined" ? "unsupported" : Notification.permission
  );
  const [reminderError, setReminderError] = useState("");
  const [expenseView, setExpenseView] = useState("week");
  const [periodAnchor, setPeriodAnchor] = useState(() => {
    const now = new Date();
    return [
      now.getFullYear(),
      String(now.getMonth() + 1).padStart(2, "0"),
      String(now.getDate()).padStart(2, "0"),
    ].join("-");
  });
  const recognitionRef = useRef(null);
  const localRecorderRef = useRef(null);
  const localStreamRef = useRef(null);
  const localChunksRef = useRef([]);
  const localRecordingTimeoutRef = useRef(null);

  const SpeechRecognition =
    window.SpeechRecognition || window.webkitSpeechRecognition;

  useEffect(() => {
    return () => {
      recognitionRef.current?.abort();
      window.clearTimeout(localRecordingTimeoutRef.current);
      localStreamRef.current?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  useEffect(() => {
    function syncPage() {
      setActivePage(currentPageFromHash());
    }

    window.addEventListener("hashchange", syncPage);
    if (!PAGE_IDS.has(window.location.hash.slice(1))) {
      window.history.replaceState(null, "", "#dashboard");
    }
    return () => window.removeEventListener("hashchange", syncPage);
  }, []);

  useEffect(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]");
      if (!Array.isArray(stored)) {
        throw new Error("Saved expenses are not in the expected format.");
      }
      setExpenses(stored);
      const savedPayments = JSON.parse(
        localStorage.getItem(PAYMENT_STORAGE_KEY) ?? "[]"
      );
      if (!Array.isArray(savedPayments)) {
        throw new Error("Saved payments are not in the expected format.");
      }
      setPayments(savedPayments);
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? `Couldn't load saved expenses: ${loadError.message}`
          : "Couldn't load saved expenses from this device."
      );
    }
  }, []);

  function toggleListening() {
    if (isListening) {
      recognitionRef.current?.stop();
      return;
    }

    if (!SpeechRecognition) {
      setCanUseLocalTranscription(true);
      setError(
        "Browser speech isn't available here. You can use Sarvam transcription instead."
      );
      return;
    }

    setError("");
    setInterimTranscript("");
    setSpokenAnswer("");

    const recognition = new SpeechRecognition();
    recognition.lang = language;
    recognition.continuous = true;
    recognition.interimResults = true;
    let latestInterim = "";

    recognition.onstart = () => setIsListening(true);
    recognition.onresult = (event) => {
      let interim = "";
      let final = "";

      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        const result = event.results[index];
        if (result.isFinal) {
          final += result[0].transcript;
        } else {
          interim += result[0].transcript;
        }
      }

      latestInterim = interim.trim();
      if (final) {
        setTranscript((current) =>
          [current, final.trim()].filter(Boolean).join(" ")
        );
      }
      setInterimTranscript(interim);
      setError("");
    };
    recognition.onnomatch = () => {
      setError("I heard audio but couldn't recognize the words. Try speaking clearly or type the entry.");
    };
    recognition.onerror = (event) => {
      setIsListening(false);
      setInterimTranscript("");

      if (event.error === "not-allowed" || event.error === "service-not-allowed") {
        setError("Microphone access is blocked. Allow microphone access for this site in your browser settings, then try again.");
      } else if (event.error === "no-speech") {
        setError("I didn't hear speech. Check your microphone, then tap the mic and try again.");
      } else if (event.error === "audio-capture") {
        setError("No microphone was found. Connect or enable a microphone, or type the entry instead.");
      } else if (event.error === "network") {
        setCanUseLocalTranscription(true);
        setError("The browser speech service couldn't connect. Try Sarvam transcription instead.");
      } else if (event.error === "language-not-supported") {
        setError("Speech recognition doesn't support this language here. Switch between Hindi and English, or type the entry.");
      } else if (event.error !== "aborted") {
        setError(`Voice recognition failed (${event.error}). Check microphone permission and try again, or type the entry.`);
      }
    };
    recognition.onend = () => {
      setIsListening(false);
      if (latestInterim) {
        setTranscript((current) =>
          [current, latestInterim].filter(Boolean).join(" ")
        );
        setError("The browser ended listening before confirming the words. Check the transcript before saving.");
      }
      setInterimTranscript("");
    };
    recognitionRef.current = recognition;

    try {
      recognition.start();
    } catch (startError) {
      setIsListening(false);
      setError(
        startError instanceof Error
          ? `Couldn't start voice input: ${startError.message}`
          : "Couldn't start voice input. Check microphone permission and try again."
      );
    }
  }

  async function toggleLocalRecording() {
    if (isLocalRecording) {
      window.clearTimeout(localRecordingTimeoutRef.current);
      localRecorderRef.current?.stop();
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      setError("Local recording isn't supported in this browser. Try Chrome or Edge, or type your entry.");
      return;
    }

    setError("");
    setTranscript("");
    setInterimTranscript("");
    setSpokenAnswer("");

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      localStreamRef.current = stream;
      const recorder = new MediaRecorder(stream);
      localRecorderRef.current = recorder;
      localChunksRef.current = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) localChunksRef.current.push(event.data);
      };
      recorder.onstop = async () => {
        setIsLocalRecording(false);
        stream.getTracks().forEach((track) => track.stop());
        localStreamRef.current = null;
        const recording = new Blob(localChunksRef.current, {
          type: recorder.mimeType || "audio/webm",
        });
        localChunksRef.current = [];
        if (recording.size === 0) {
          setError("No audio was recorded. Check your microphone and try again.");
          return;
        }

        setIsTranscribing(true);
        try {
          const audioContext = new AudioContext();
          try {
            const decoded = await audioContext.decodeAudioData(
              await recording.arrayBuffer()
            );
            const samples = resampleToMono(decoded, 16000);
            const wav = encodePcm16Wav(samples, 16000);
            const speechLanguage = language;
            const form = new FormData();
            form.append("file", wav, "expense.wav");
            const response = await fetch(
              `/api/transcribe?language=${speechLanguage}`,
              { method: "POST", body: form }
            );
            const result = await response.json();
            if (!response.ok) {
              throw new Error(result.error || "Sarvam transcription failed.");
            }
            setTranscript(result.transcript);
            setError("");
          } finally {
            await audioContext.close();
          }
        } catch (transcriptionError) {
          setError(
            transcriptionError instanceof Error
              ? transcriptionError.message
              : "Couldn't send this recording to Sarvam. Try again or type your entry."
          );
        } finally {
          setIsTranscribing(false);
        }
      };
      recorder.start();
      setIsLocalRecording(true);
      localRecordingTimeoutRef.current = window.setTimeout(() => {
        if (recorder.state === "recording") recorder.stop();
      }, 30_000);
    } catch (recordingError) {
      localStreamRef.current?.getTracks().forEach((track) => track.stop());
      localStreamRef.current = null;
      setError(
        recordingError instanceof Error && recordingError.name === "NotAllowedError"
          ? "Microphone access is blocked. Allow microphone access for this site, then try again."
          : recordingError instanceof Error
            ? `Couldn't start local recording: ${recordingError.message}`
            : "Couldn't start local recording. Check microphone permission and try again."
      );
    }
  }

  function prepareExpenses() {
    const answer = getMonthlySpendAnswer(transcript, expenses, new Date(), language);
    if (answer) {
      setDrafts([]);
      setPaymentDrafts([]);
      setError("");
      setSpokenAnswer(answer.text);

      if (
        "speechSynthesis" in window &&
        "SpeechSynthesisUtterance" in window
      ) {
        try {
          const utterance = new SpeechSynthesisUtterance(answer.text);
          configureSpeechUtterance(
            utterance,
            language,
            speechVoices
          );
          window.speechSynthesis.speak(utterance);
        } catch (speechError) {
          setError(
            speechError instanceof Error
              ? `Couldn't speak the answer: ${speechError.message}`
              : "Couldn't speak the answer."
          );
        }
      } else {
        setError("Spoken answers aren't supported in this browser.");
      }
      return;
    }

    setSpokenAnswer("");
    const parsed = parseExpenseTranscript(transcript);
    const parsedPayments = parsePaymentTranscript(transcript);
    if (parsed.length === 0 && parsedPayments.length === 0) {
      setError("I couldn't find an amount. Try saying something like “chai 20 rupees”.");
      setDrafts([]);
      setPaymentDrafts([]);
      return;
    }

    setError("");
    setSavedMessage("");
    setDrafts(
      parsed.map((expense, index) => ({
        ...expense,
        id: `${Date.now()}-${index}`,
      }))
    );
    setPaymentDrafts(
      parsedPayments.map((payment, index) => ({
        ...payment,
        id: `${Date.now()}-payment-${index}`,
      }))
    );
  }

  function updateDraft(id, field, value) {
    setDrafts((current) =>
      current.map((draft) =>
        draft.id === id ? { ...draft, [field]: value } : draft
      )
    );
  }

  function updatePaymentDraft(id, field, value) {
    setPaymentDrafts((current) =>
      current.map((payment) =>
        payment.id === id ? { ...payment, [field]: value } : payment
      )
    );
  }

  function saveExpenses() {
    if (
      drafts.some(
        (draft) =>
          !draft.item.trim() ||
          !Number.isFinite(Number(draft.amount)) ||
          Number(draft.amount) <= 0 ||
          !/^\d{4}-\d{2}-\d{2}$/.test(draft.date)
      )
    ) {
      setError("Check each item: add a name, a valid amount, and a date.");
      return;
    }

    try {
      const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]");
      if (!Array.isArray(stored)) {
        throw new Error("Saved expenses are not in the expected format.");
      }

      const expenses = drafts.map(({ id, ...expense }) => ({
        ...expense,
        amount: Number(expense.amount),
        id:
          typeof crypto !== "undefined" && crypto.randomUUID
            ? crypto.randomUUID()
            : `${Date.now()}-${Math.random().toString(16).slice(2)}`,
      }));
      localStorage.setItem(STORAGE_KEY, JSON.stringify([...stored, ...expenses]));
      setExpenses((current) => [...current, ...expenses]);
      setSavedMessage(
        `${expenses.length} expense${expenses.length === 1 ? "" : "s"} saved on this device.`
      );
      setDrafts([]);
      setError("");
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? `Couldn't save expenses: ${saveError.message}`
          : "Couldn't save expenses on this device."
      );
    }
  }

  function savePayments() {
    if (
      paymentDrafts.some(
        (payment) =>
          !payment.name.trim() ||
          !Number.isFinite(Number(payment.amount)) ||
          Number(payment.amount) <= 0 ||
          !/^\d{4}-\d{2}-\d{2}$/.test(payment.dueDate)
      )
    ) {
      setError("Check each payment: add a name, a valid amount, and a due date.");
      return;
    }

    try {
      const stored = JSON.parse(
        localStorage.getItem(PAYMENT_STORAGE_KEY) ?? "[]"
      );
      if (!Array.isArray(stored)) {
        throw new Error("Saved payments are not in the expected format.");
      }

      const nextPayments = paymentDrafts.map(({ id, ...payment }) => ({
        ...payment,
        amount: Number(payment.amount),
        dueDay: payment.recurring
          ? Number(payment.dueDate.slice(-2))
          : null,
        id:
          typeof crypto !== "undefined" && crypto.randomUUID
            ? crypto.randomUUID()
            : `${Date.now()}-${Math.random().toString(16).slice(2)}`,
      }));
      localStorage.setItem(
        PAYMENT_STORAGE_KEY,
        JSON.stringify([...stored, ...nextPayments])
      );
      setPayments((current) => [...current, ...nextPayments]);
      setSavedMessage(
        `${nextPayments.length} payment${nextPayments.length === 1 ? "" : "s"} saved on this device.`
      );
      setPaymentDrafts([]);
      setError("");
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? `Couldn't save payments: ${saveError.message}`
          : "Couldn't save payments on this device."
      );
    }
  }

  function downloadCsv() {
    try {
      const csv = buildCsv(expenses, payments);
      const blob = new Blob([`\uFEFF${csv}`], {
        type: "text/csv;charset=utf-8",
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "voice-money-coach.csv";
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 0);
    } catch (exportError) {
      setError(
        exportError instanceof Error
          ? `Couldn't export CSV: ${exportError.message}`
          : "Couldn't export CSV."
      );
    }
  }

  function changeLanguage(event) {
    setLanguage(event.target.value);
  }

  const today = new Intl.DateTimeFormat(language, {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(new Date());
  const periodRange = getPeriodRange(expenseView, periodAnchor);
  const visibleExpenses = expenses
    .filter(
      (expense) =>
        expense.date >= periodRange.start && expense.date <= periodRange.end
    )
    .sort((left, right) => right.date.localeCompare(left.date));
  const periodTotal = visibleExpenses.reduce(
    (total, expense) => total + Number(expense.amount),
    0
  );
  const groupedExpenses = visibleExpenses.reduce((groups, expense) => {
    if (!groups[expense.date]) groups[expense.date] = [];
    groups[expense.date].push(expense);
    return groups;
  }, {});
  const groupedDates = Object.keys(groupedExpenses).sort((a, b) =>
    b.localeCompare(a)
  );
  const reminders = getDueReminders(payments, new Date(), language);
  const reminderKey = reminders.map((reminder) => reminder.id).join("|");

  useEffect(() => {
    if (reminders.length === 0) return;

    try {
      const spokenKeys = JSON.parse(
        localStorage.getItem(SPOKEN_REMINDERS_KEY) ?? "[]"
      );
      if (!Array.isArray(spokenKeys)) {
        throw new Error("Saved voice reminder state is not in the expected format.");
      }
      if (
        reminderKey &&
        !spokenKeys.includes(reminderKey) &&
        "speechSynthesis" in window &&
        "SpeechSynthesisUtterance" in window
      ) {
        const utterance = new SpeechSynthesisUtterance(
          reminders.map((reminder) => reminder.speech).join(" ")
        );
        configureSpeechUtterance(
          utterance,
          language,
          speechVoices
        );
        utterance.onerror = () => {
          setReminderError("Voice reminder playback failed. You can try again from this page.");
        };
        localStorage.setItem(
          SPOKEN_REMINDERS_KEY,
          JSON.stringify([...spokenKeys.slice(-19), reminderKey])
        );
        window.speechSynthesis.speak(utterance);
      }
    } catch (speechError) {
      setReminderError(
        speechError instanceof Error
          ? `Couldn't start voice reminders: ${speechError.message}`
          : "Couldn't start voice reminders."
      );
    }

    if (notificationPermission !== "granted") return;

    try {
      const notifiedKeys = JSON.parse(
        localStorage.getItem(NOTIFIED_REMINDERS_KEY) ?? "[]"
      );
      if (!Array.isArray(notifiedKeys)) {
        throw new Error("Saved notification state is not in the expected format.");
      }
      if (reminderKey && !notifiedKeys.includes(reminderKey)) {
        for (const reminder of reminders) {
          new Notification(reminder.title, {
            body: reminder.body,
            tag: reminder.id,
          });
        }
        localStorage.setItem(
          NOTIFIED_REMINDERS_KEY,
          JSON.stringify([...notifiedKeys.slice(-19), reminderKey])
        );
      }
    } catch (notificationError) {
      setReminderError(
        notificationError instanceof Error
          ? `Couldn't show browser notifications: ${notificationError.message}`
          : "Couldn't show browser notifications."
      );
    }
  }, [reminderKey, notificationPermission, language]);

  async function enableNotifications() {
    if (typeof Notification === "undefined") {
      setNotificationPermission("unsupported");
      return;
    }

    try {
      const permission = await Notification.requestPermission();
      setNotificationPermission(permission);
      if (permission === "denied") {
        setReminderError(
          "Browser notifications are blocked. You can change this in your browser settings."
        );
      } else {
        setReminderError("");
      }
    } catch (permissionError) {
      setReminderError(
        permissionError instanceof Error
          ? `Couldn't request notification permission: ${permissionError.message}`
          : "Couldn't request notification permission."
      );
    }
  }

  function speakRemindersAgain() {
    if (
      !("speechSynthesis" in window) ||
      !("SpeechSynthesisUtterance" in window)
    ) {
      setReminderError("Voice reminders aren't supported in this browser.");
      return;
    }

    try {
      const utterance = new SpeechSynthesisUtterance(
        reminders.map((reminder) => reminder.speech).join(" ")
      );
      configureSpeechUtterance(
        utterance,
        language,
        speechVoices
      );
      utterance.onerror = () => {
        setReminderError("Voice reminder playback failed. Please try again.");
      };
      setReminderError("");
      window.speechSynthesis.speak(utterance);
    } catch (speechError) {
      setReminderError(
        speechError instanceof Error
          ? `Couldn't start voice reminders: ${speechError.message}`
          : "Couldn't start voice reminders."
      );
    }
  }

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="#" aria-label="Rupee home">
          <span className="brand-mark" aria-hidden="true">
            ₹
          </span>
          <span>rupee</span>
        </a>
        <div className="topbar-actions">
          <span className="topbar-caption">
            {t(language, "your money, in your words")}
          </span>
          <label className="language-picker">
            <span className="sr-only">{t(language, "Speech language")}</span>
            <select
              value={language}
              onChange={changeLanguage}
              aria-label={t(language, "Speech language")}
              disabled={isListening || isLocalRecording || isTranscribing}
            >
              {Object.entries(LANGUAGES).map(([code, details]) => (
                <option key={code} value={code}>
                  {details.label}
                </option>
              ))}
            </select>
            <span aria-hidden="true">⌄</span>
          </label>
        </div>
      </header>

      <nav className="main-nav" aria-label="Main navigation">
        {["dashboard", "expenses", "payments", "coach"].map((page) => {
          const label = {
            dashboard: "Dashboard",
            expenses: "Expenses",
            payments: "Payments",
            coach: "AI Coach",
          }[page];
          return (
          <a
            key={page}
            className={activePage === page ? "is-active" : ""}
            href={`#${page}`}
            aria-current={activePage === page ? "page" : undefined}
          >
            {t(language, label)}
          </a>
          );
        })}
      </nav>

      <section
        className="intro"
        aria-labelledby="welcome-heading"
        hidden={activePage !== "dashboard"}
      >
        <p className="eyebrow">{today}</p>
        <h1 id="welcome-heading">
          {t(language, "Small spends,")}
          <br />
          <span>{t(language, "in your words.")}</span>
        </h1>
        <p className="intro-copy">
          {t(language, "Tell me what you spent today. I’ll keep it all in one place.")}
        </p>
      </section>

      <section
        className="voice-card"
        aria-label="Voice expense entry"
        hidden={activePage !== "expenses"}
      >
        <div className="card-topline">
          <span className="card-label">
            <span className={`status-dot${isListening || isLocalRecording ? " is-live" : ""}`} />
            {isLocalRecording
              ? "Recording"
              : isTranscribing
                ? "Transcribing with Sarvam"
                : isListening
              ? t(language, "Listening now")
              : t(language, "Ready when you are")}
          </span>
        </div>

        <div className="mic-area">
          <button
            className={`mic-button${isListening || isLocalRecording ? " is-listening" : ""}`}
            type="button"
            onClick={toggleListening}
            disabled={isTranscribing || isLocalRecording}
            aria-label={t(
              language,
              isListening ? "Stop recording" : "Start browser speech recognition"
            )}
            aria-pressed={isListening}
          >
            <span className="mic-button-inner">
              <MicrophoneIcon active={isListening || isLocalRecording} />
            </span>
          </button>
          <p className="mic-hint">
            {isLocalRecording
              ? "Tap below to finish local recording"
              : isTranscribing
                ? "Sending audio to Sarvam…"
                : isListening
              ? t(language, "Tap to finish")
              : LANGUAGES[language].prompt}
          </p>
        </div>

        {(canUseLocalTranscription || isLocalRecording || isTranscribing) && (
          <>
            <p className="transcription-privacy-note">
              {t(language, "Your recording is sent to Sarvam for transcription.")}
            </p>
            <button
              className={`local-record-button${isLocalRecording ? " is-recording" : ""}`}
              type="button"
              onClick={toggleLocalRecording}
              disabled={isTranscribing}
            >
              {isLocalRecording
                ? t(language, "Stop recording")
                : isTranscribing
                  ? t(language, "Sending to Sarvam…")
                  : t(language, "Use Sarvam transcription")}
            </button>
          </>
        )}

        <div
          className={`transcript-box${transcript || interimTranscript ? " has-text" : ""}`}
          aria-live="polite"
          aria-atomic="true"
        >
          {transcript || interimTranscript ? (
            <p>
              {transcript && <span>{transcript} </span>}
              {interimTranscript && (
                <span className="interim-text">{interimTranscript}</span>
              )}
            </p>
          ) : (
            <p className="transcript-placeholder">
              {t(language, "Your words will appear here as you speak")}
            </p>
          )}
        </div>

        {error && !isListening && (
          <form
            className="manual-entry-form"
            onSubmit={(event) => {
              event.preventDefault();
              const entry = manualEntry.trim();
              if (!entry) return;
              setTranscript((current) =>
                [current, entry].filter(Boolean).join(" ")
              );
              setManualEntry("");
              setError("");
            }}
          >
            <label htmlFor="manual-entry">
              {t(language, "Voice not working? Type what you spent")}
            </label>
            <div>
              <input
                id="manual-entry"
                value={manualEntry}
                onChange={(event) => setManualEntry(event.target.value)}
                placeholder={t(language, "e.g. Chai 20 rupees")}
                maxLength={500}
              />
              <button type="submit" disabled={!manualEntry.trim()}>
                {t(language, "Use text")}
              </button>
            </div>
          </form>
        )}

        {spokenAnswer && (
          <p className="spoken-answer" role="status">
            {spokenAnswer}
          </p>
        )}

        {transcript && !isListening && (
          <button
            className="parse-button"
            type="button"
            onClick={prepareExpenses}
          >
            {parsePaymentTranscript(transcript).length > 0
              ? t(language, "Review payment")
              : getMonthlySpendAnswer(transcript, expenses, new Date(), language)
                ? t(language, "Ask about spending")
                : t(language, "Review expenses")}
            <span aria-hidden="true">→</span>
          </button>
        )}

        {drafts.length > 0 && (
          <section
            className="review-section"
            aria-label={t(language, "Review expenses")}
          >
            <div className="review-heading">
              <div>
                <p className="review-eyebrow">
                  {t(language, "Check before saving")}
                </p>
                <h2>
                  {drafts.length === 1
                    ? t(language, "One expense found")
                    : `${drafts.length} ${t(language, "expenses found")}`}
                </h2>
              </div>
              <span className="review-count">{drafts.length}</span>
            </div>

            <div className="draft-list">
              {drafts.map((draft, index) => (
                <article className="draft-card" key={draft.id}>
                  <div className="draft-card-top">
                    <span className="draft-number">ITEM {index + 1}</span>
                    <button
                      className="delete-draft"
                      type="button"
                      aria-label={`Delete ${draft.item} expense`}
                      onClick={() =>
                        setDrafts((current) =>
                          current.filter((entry) => entry.id !== draft.id)
                        )
                      }
                    >
                      {t(language, "Delete")}
                    </button>
                  </div>
                  <label>
                    <span>{t(language, "What was it?")}</span>
                    <input
                      value={draft.item}
                      onChange={(event) =>
                        updateDraft(draft.id, "item", event.target.value)
                      }
                    />
                  </label>
                  <div className="draft-fields">
                    <label>
                      <span>{t(language, "Amount (₹)")}</span>
                      <input
                        type="number"
                        min="0.01"
                        step="0.01"
                        value={draft.amount}
                        onChange={(event) =>
                          updateDraft(draft.id, "amount", event.target.value)
                        }
                      />
                    </label>
                    <label>
                      <span>{t(language, "Category")}</span>
                      <select
                        value={draft.category}
                        onChange={(event) =>
                          updateDraft(draft.id, "category", event.target.value)
                        }
                      >
                        {CATEGORIES.map((category) => (
                          <option key={category} value={category}>
                            {t(language, category)}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <label>
                    <span>{t(language, "Date")}</span>
                    <input
                      type="date"
                      value={draft.date}
                      onChange={(event) =>
                        updateDraft(draft.id, "date", event.target.value)
                      }
                    />
                  </label>
                </article>
              ))}
            </div>
            <button
              className="save-button"
              type="button"
              onClick={saveExpenses}
              disabled={drafts.length === 0}
            >
              {t(language, drafts.length === 1 ? "Save expense" : "Save expenses")}
            </button>
          </section>
        )}

        {paymentDrafts.length > 0 && (
          <section
            className="review-section"
            aria-label={t(language, "Review upcoming payments")}
          >
            <div className="review-heading">
              <div>
                <p className="review-eyebrow">
                  {t(language, "Check before saving")}
                </p>
                <h2>
                  {paymentDrafts.length === 1
                    ? t(language, "One payment found")
                    : `${paymentDrafts.length} ${t(language, "payments found")}`}
                </h2>
              </div>
              <span className="review-count">{paymentDrafts.length}</span>
            </div>
            <div className="draft-list">
              {paymentDrafts.map((payment, index) => (
                <article className="draft-card" key={payment.id}>
                  <div className="draft-card-top">
                    <span className="draft-number">PAYMENT {index + 1}</span>
                    <button
                      className="delete-draft"
                      type="button"
                      aria-label={`Delete ${payment.name} payment`}
                      onClick={() =>
                        setPaymentDrafts((current) =>
                          current.filter((entry) => entry.id !== payment.id)
                        )
                      }
                    >
                      {t(language, "Delete")}
                    </button>
                  </div>
                  <label>
                    <span>{t(language, "Payment name")}</span>
                    <input
                      value={payment.name}
                      onChange={(event) =>
                        updatePaymentDraft(payment.id, "name", event.target.value)
                      }
                    />
                  </label>
                  <div className="draft-fields">
                    <label>
                      <span>{t(language, "Amount (₹)")}</span>
                      <input
                        type="number"
                        min="0.01"
                        step="0.01"
                        value={payment.amount}
                        onChange={(event) =>
                          updatePaymentDraft(
                            payment.id,
                            "amount",
                            event.target.value
                          )
                        }
                      />
                    </label>
                    <label>
                      <span>{t(language, "Frequency")}</span>
                      <select
                        value={payment.recurring ? "monthly" : "once"}
                        onChange={(event) =>
                          updatePaymentDraft(
                            payment.id,
                            "recurring",
                            event.target.value === "monthly"
                          )
                        }
                      >
                        <option value="once">{t(language, "One time")}</option>
                        <option value="monthly">{t(language, "Every month")}</option>
                      </select>
                    </label>
                  </div>
                  <label>
                    <span>{t(language, "Next due date")}</span>
                    <input
                      type="date"
                      value={payment.dueDate}
                      onChange={(event) =>
                        updatePaymentDraft(
                          payment.id,
                          "dueDate",
                          event.target.value
                        )
                      }
                    />
                  </label>
                  <p className="payment-type-note">{payment.type}</p>
                </article>
              ))}
            </div>
            <button
              className="save-button"
              type="button"
              onClick={savePayments}
              disabled={paymentDrafts.length === 0}
            >
              {t(language, paymentDrafts.length === 1 ? "Save payment" : "Save payments")}
            </button>
          </section>
        )}

        {error && (
          <p className="error-message" role="alert">
            {error}
          </p>
        )}
        {savedMessage && (
          <p className="success-message" role="status">
            {savedMessage}
          </p>
        )}
      </section>

      <section
        className="history-section"
        aria-labelledby="history-heading"
        hidden={activePage !== "expenses"}
      >
        <div className="history-title-row">
          <div>
            <p className="eyebrow">{t(language, "Your money, at a glance")}</p>
            <h2 id="history-heading">{t(language, "Spending history")}</h2>
          </div>
          <button className="export-button" type="button" onClick={downloadCsv}>
            {t(language, "Export CSV")}
          </button>
        </div>

        <div
          className="view-switcher"
          role="group"
          aria-label={t(language, "Spending period")}
        >
          {EXPENSE_VIEWS.map((view) => (
            <button
              key={view.value}
              type="button"
              aria-pressed={expenseView === view.value}
              className={expenseView === view.value ? "is-selected" : ""}
              onClick={() => setExpenseView(view.value)}
            >
              {t(language, view.label)}
            </button>
          ))}
        </div>

        <div className="period-navigation">
          <button
            type="button"
            className="period-arrow"
            aria-label={`Previous ${expenseView}`}
            onClick={() =>
              setPeriodAnchor((current) =>
                movePeriod(current, expenseView, -1)
              )
            }
          >
            ‹
          </button>
          <p>{formatPeriodLabel(expenseView, periodRange, language)}</p>
          <button
            type="button"
            className="period-arrow"
            aria-label={`Next ${expenseView}`}
            onClick={() =>
              setPeriodAnchor((current) =>
                movePeriod(current, expenseView, 1)
              )
            }
          >
            ›
          </button>
        </div>

        <div className="period-summary">
          <div>
            <span>{t(language, "Total spent")}</span>
            <strong>{formatCurrency(periodTotal)}</strong>
          </div>
          <div className="summary-count">
            <strong>{visibleExpenses.length}</strong>
            <span>
              {t(language, visibleExpenses.length === 1 ? "expense" : "expenses")}
            </span>
          </div>
        </div>

        {groupedDates.length > 0 ? (
          <div className="history-list">
            {groupedDates.map((date) => {
              const dayExpenses = groupedExpenses[date];
              const dayTotal = dayExpenses.reduce(
                (total, expense) => total + Number(expense.amount),
                0
              );
              return (
                <section className="history-day" key={date}>
                  <div className="history-day-heading">
                    <h3>
                      {formatDate(date, {
                        weekday: "short",
                        day: "numeric",
                        month: "short",
                      }, language)}
                    </h3>
                    <span>{formatCurrency(dayTotal)}</span>
                  </div>
                  {dayExpenses.map((expense) => (
                    <article className="history-expense" key={expense.id}>
                      <div className="expense-mark" aria-hidden="true">
                        {expense.item.slice(0, 1).toUpperCase()}
                      </div>
                      <div className="expense-description">
                        <strong>{expense.item}</strong>
                        <span>{t(language, expense.category)}</span>
                      </div>
                      <strong className="expense-amount">
                        {formatCurrency(Number(expense.amount))}
                      </strong>
                    </article>
                  ))}
                </section>
              );
            })}
          </div>
        ) : (
          <p className="history-empty">
            {t(language, "No expenses for this period. Your saved entries will show up here.")}
          </p>
        )}
      </section>

      <section
        className="payments-section"
        aria-labelledby="payments-heading"
        hidden={activePage !== "payments"}
      >
        <div className="history-title-row">
          <div>
            <p className="eyebrow">{t(language, "Plan ahead")}</p>
            <h2 id="payments-heading">{t(language, "Upcoming payments")}</h2>
          </div>
          <span className="payment-count">{payments.length}</span>
        </div>
        <div className="payment-settings">
          {notificationPermission === "default" && (
            <button
              className="export-button"
              type="button"
              onClick={enableNotifications}
            >
              {t(language, "Enable browser notifications")}
            </button>
          )}
          {notificationPermission === "granted" && (
            <span className="notification-note">
              {t(language, "Notifications are enabled")}
            </span>
          )}
        </div>
        {payments.length > 0 ? (
          <div className="payments-list">
            {[...payments]
              .sort((left, right) =>
                getNextDueDate(left).localeCompare(getNextDueDate(right))
              )
              .map((payment) => (
                <article className="payment-row" key={payment.id}>
                  <div className="payment-symbol" aria-hidden="true">
                    {payment.type === "EMI" ? "E" : "₹"}
                  </div>
                  <div className="payment-description">
                    <strong>{payment.name}</strong>
                    <span>
                      {payment.recurring
                        ? t(language, "Every month")
                        : payment.type}{" "}
                      · {t(language, "Due")}{" "}
                      {formatDate(getNextDueDate(payment), {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      })}
                    </span>
                  </div>
                  <strong className="payment-amount">
                    {formatCurrency(Number(payment.amount))}
                  </strong>
                </article>
              ))}
          </div>
        ) : (
          <p className="history-empty">
            {t(language, "Bills, recharges, and EMIs you save will appear here.")}
          </p>
        )}
      </section>

      {reminders.length > 0 && (
        <section
          className="reminder-banner"
          aria-labelledby="reminder-heading"
          hidden={activePage !== "payments"}
        >
          <div className="reminder-banner-top">
            <div className="reminder-icon" aria-hidden="true">
              !
            </div>
            <div>
              <p className="reminder-eyebrow">{t(language, "A gentle heads-up")}</p>
              <h2 id="reminder-heading">
                {reminders.length === 1
                  ? reminders[0].title
                  : `${reminders.length} reminders for you`}
              </h2>
            </div>
          </div>
          <ul>
            {reminders.map((reminder) => (
              <li key={reminder.id}>{reminder.body}</li>
            ))}
          </ul>
          {language === "hi-IN" &&
            speechVoices.length > 0 &&
            !getVoiceForLanguage(speechVoices, language) && (
              <p className="notification-note" role="status">
                {t(language, "No Hindi speech voice is installed in this browser.")}
              </p>
            )}
          <div className="reminder-actions">
            <button type="button" onClick={speakRemindersAgain}>
              {t(language, "Hear reminder")}
            </button>
            {notificationPermission === "default" && (
              <button
                type="button"
                className="notification-action"
                onClick={enableNotifications}
              >
                {t(language, "Enable notifications")}
              </button>
            )}
            {notificationPermission === "denied" && (
              <span className="notification-note">
                Notifications are blocked in browser settings.
              </span>
            )}
            {notificationPermission === "unsupported" && (
              <span className="notification-note">
                Browser notifications aren’t supported here.
              </span>
            )}
          </div>
          {reminderError && (
            <p className="reminder-error" role="alert">
              {reminderError}
            </p>
          )}
        </section>
      )}

      {activePage === "coach" && (
        <AiCoach
          expenses={expenses}
          payments={payments}
          language={language}
        />
      )}

      <Dashboard
        expenses={expenses}
        language={language}
        hidden={activePage !== "dashboard"}
      />

      <section
        className="example-section"
        aria-label="Example phrases"
        hidden={activePage !== "expenses"}
      >
        <p className="example-heading">{t(language, "Try saying")}</p>
        <div className="example-list">
          <span className="example-chip">“Chai pe 20 rupaye”</span>
          <span className="example-chip">“Spent 450 on groceries”</span>
          <span className="example-chip">
            “Notify me payment of 2000 on 2nd of Dec”
          </span>
        </div>
      </section>

      <footer className="privacy-note">
        <span aria-hidden="true">✦</span>
        {t(language, "Your expenses stay on this device.")}
      </footer>
    </main>
  );
}

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
