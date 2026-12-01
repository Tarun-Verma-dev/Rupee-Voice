function monthKey(date) {
  return date.slice(0, 7);
}

export function summarizeCoachContext(expenses, payments, now = new Date()) {
  const referenceDate =
    now instanceof Date ? now : new Date(`${now}T00:00:00`);
  if (Number.isNaN(referenceDate.getTime())) {
    throw new Error("AI context date must be a valid date.");
  }
  const currentMonth = [
    referenceDate.getFullYear(),
    String(referenceDate.getMonth() + 1).padStart(2, "0"),
  ].join("-");
  const monthlyExpenses = expenses.filter(
    (expense) =>
      typeof expense.date === "string" &&
      monthKey(expense.date) === currentMonth &&
      Number.isFinite(Number(expense.amount)) &&
      Number(expense.amount) > 0
  );
  const total = monthlyExpenses.reduce(
    (sum, expense) => sum + Number(expense.amount),
    0
  );
  const categories = {};

  for (const expense of monthlyExpenses) {
    const category =
      typeof expense.category === "string" ? expense.category : "Other";
    categories[category] =
      (categories[category] ?? 0) + Number(expense.amount);
  }

  const upcomingPayments = payments
    .filter(
      (payment) =>
        typeof payment.name === "string" &&
        Number.isFinite(Number(payment.amount)) &&
        typeof payment.dueDate === "string"
    )
    .map((payment) => ({
      name: payment.name.slice(0, 80),
      amount: Number(payment.amount),
      dueDate: payment.dueDate,
      recurring: Boolean(payment.recurring),
    }))
    .sort((left, right) => left.dueDate.localeCompare(right.dueDate))
    .slice(0, 10);

  return {
    month: currentMonth,
    expenseCount: monthlyExpenses.length,
    monthlyTotal: Math.round(total * 100) / 100,
    categoryTotals: Object.fromEntries(
      Object.entries(categories).map(([category, amount]) => [
        category,
        Math.round(amount * 100) / 100,
      ])
    ),
    upcomingPayments,
  };
}

export function validateCoachRequest(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { error: "Request body must be an object." };
  }
  if (typeof body.message !== "string" || !body.message.trim()) {
    return { error: "Enter a question for the AI Coach." };
  }
  if (body.message.length > 1000) {
    return { error: "Question must be 1,000 characters or fewer." };
  }

  const supportedLanguages = new Set(["en-IN", "hi-IN", "hinglish", "auto"]);
  const language = supportedLanguages.has(body.language)
    ? body.language
    : "en-IN";
  const expenses = Array.isArray(body.expenses) ? body.expenses.slice(0, 2000) : [];
  const payments = Array.isArray(body.payments) ? body.payments.slice(0, 200) : [];

  return {
    message: body.message.trim(),
    language,
    expenses,
    payments,
  };
}
