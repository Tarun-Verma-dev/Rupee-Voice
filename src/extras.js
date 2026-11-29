function monthOf(date) {
  const parsed =
    date instanceof Date
      ? date
      : new Date(
          Number(date.slice(0, 4)),
          Number(date.slice(5, 7)) - 1,
          Number(date.slice(8, 10))
        );
  const year = parsed.getFullYear();
  const month = String(parsed.getMonth() + 1).padStart(2, "0");
  return `${year}-${month}`;
}

function formatCurrency(amount) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(amount);
}

export function findSpendingLeaks(expenses, monthKey, limit = 200, minimumCount = 3) {
  const groups = new Map();

  for (const expense of expenses) {
    if (!expense.date?.startsWith(`${monthKey}-`)) continue;
    const amount = Number(expense.amount);
    if (!Number.isFinite(amount) || amount <= 0 || amount > limit) continue;

    const name = String(expense.item ?? "").trim();
    const key = name.toLocaleLowerCase("en-IN");
    if (!key) continue;

    const group = groups.get(key) ?? { name, count: 0, total: 0 };
    group.count += 1;
    group.total += amount;
    groups.set(key, group);
  }

  return Array.from(groups.values())
    .filter((group) => group.count >= minimumCount)
    .map((group) => ({
      ...group,
      average: group.total / group.count,
    }))
    .sort((left, right) => right.total - left.total);
}

export function getMonthlySpendAnswer(
  transcript,
  expenses,
  today = new Date(),
  language = "en-IN"
) {
  const normalized = transcript
    .toLowerCase()
    .replace(/[?!.,]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const asksMonthlyTotal =
    (/\b(is|iss)\s+mahine\b/.test(normalized) &&
      /\b(kitna|kharcha|kharch|spend|total)\b/.test(normalized)) ||
    (/\b(this month|monthly)\b/.test(normalized) &&
      /\b(how much|spent|spend|total)\b/.test(normalized));
  if (!asksMonthlyTotal) return null;

  const monthKey = monthOf(today);
  const total = expenses.reduce((sum, expense) => {
    if (!expense.date?.startsWith(`${monthKey}-`)) return sum;
    const amount = Number(expense.amount);
    return Number.isFinite(amount) ? sum + amount : sum;
  }, 0);

  return {
    total,
    text:
      language === "hi-IN"
      ? `इस महीने आपने ${formatCurrency(total)} खर्च किए हैं।`
        : `You have spent ${formatCurrency(total)} this month.`,
  };
}

export function getCategoryBudgetWarnings(budgets, categoryTotals) {
  return Object.entries(budgets)
    .map(([category, budget]) => {
      const limit = Number(budget);
      const spent = Number(categoryTotals[category] ?? 0);
      if (!Number.isFinite(limit) || limit <= 0 || spent < limit * 0.8) {
        return null;
      }

      return {
        category,
        budget: limit,
        spent,
        percent: Math.floor((spent / limit) * 100),
        status: spent >= limit ? "reached" : "near",
      };
    })
    .filter(Boolean)
    .sort((left, right) => right.percent - left.percent);
}

function csvCell(value) {
  const text = String(value ?? "");
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function buildCsv(expenses, payments) {
  const rows = [
    ["record_type", "date", "name", "amount_inr", "category", "frequency", "due_date"],
    ...expenses.map((expense) => [
      "expense",
      expense.date,
      expense.item,
      expense.amount,
      expense.category,
      "",
      "",
    ]),
    ...payments.map((payment) => [
      "payment",
      "",
      payment.name,
      payment.amount,
      payment.type,
      payment.recurring ? "monthly" : "one-time",
      payment.dueDate,
    ]),
  ];

  return rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
}
