export const CATEGORY_COLORS = {
  "Food & drink": "#347d58",
  Groceries: "#78a66e",
  Transport: "#d59b48",
  Bills: "#638ba4",
  Shopping: "#b47e9e",
  Health: "#cf725e",
  Other: "#9da8a0",
};

const CATEGORY_NAMES = Object.keys(CATEGORY_COLORS);

export function getMonthlyDashboardData(expenses, monthKey) {
  if (!/^\d{4}-\d{2}$/.test(monthKey)) {
    throw new Error(`Invalid dashboard month: ${monthKey}`);
  }

  const [year, month] = monthKey.split("-").map(Number);
  const daysInMonth = new Date(year, month, 0).getDate();
  const categoryTotals = Object.fromEntries(
    CATEGORY_NAMES.map((category) => [category, 0])
  );
  const dailyTotals = Array(daysInMonth).fill(0);

  for (const expense of expenses) {
    if (!expense.date?.startsWith(`${monthKey}-`)) continue;

    const amount = Number(expense.amount);
    const day = Number(expense.date.slice(-2));
    if (!Number.isFinite(amount) || amount < 0 || day < 1 || day > daysInMonth) {
      continue;
    }

    const category = CATEGORY_NAMES.includes(expense.category)
      ? expense.category
      : "Other";
    categoryTotals[category] += amount;
    dailyTotals[day - 1] += amount;
  }

  const total = Object.values(categoryTotals).reduce(
    (sum, amount) => sum + amount,
    0
  );

  return { total, categoryTotals, dailyTotals, daysInMonth };
}
