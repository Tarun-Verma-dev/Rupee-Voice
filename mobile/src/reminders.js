function parseLocalDate(value) {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day);
}

function localDateString(date) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

export function getNextDueDate(payment, todayValue = new Date()) {
  const today =
    todayValue instanceof Date
      ? new Date(
          todayValue.getFullYear(),
          todayValue.getMonth(),
          todayValue.getDate()
        )
      : parseLocalDate(todayValue);
  if (
    !payment.recurring ||
    payment.dueDay == null ||
    !Number.isInteger(Number(payment.dueDay))
  ) {
    return payment.dueDate;
  }

  const dueDay = Number(payment.dueDay);
  const thisMonthEnd = new Date(
    today.getFullYear(),
    today.getMonth() + 1,
    0
  ).getDate();
  const thisMonth = new Date(
    today.getFullYear(),
    today.getMonth(),
    Math.min(dueDay, thisMonthEnd)
  );
  if (thisMonth >= today) return localDateString(thisMonth);

  const nextMonthEnd = new Date(
    today.getFullYear(),
    today.getMonth() + 2,
    0
  ).getDate();
  return localDateString(
    new Date(
      today.getFullYear(),
      today.getMonth() + 1,
      Math.min(dueDay, nextMonthEnd)
    )
  );
}

function dayDifference(from, to) {
  const start = Date.UTC(from.getFullYear(), from.getMonth(), from.getDate());
  const end = Date.UTC(to.getFullYear(), to.getMonth(), to.getDate());
  return Math.round((end - start) / 86_400_000);
}

export function getDueReminders(
  payments,
  todayValue = new Date(),
  language = "en-IN"
) {
  const today =
    todayValue instanceof Date
      ? new Date(
          todayValue.getFullYear(),
          todayValue.getMonth(),
          todayValue.getDate()
        )
      : parseLocalDate(todayValue);
  const todayString = localDateString(today);
  const reminders = [];

  for (const payment of payments) {
    const dueDate = getNextDueDate(payment, today);
    if (!dueDate) continue;

    const daysUntilDue = dayDifference(today, parseLocalDate(dueDate));
    if (![0, 1, 3].includes(daysUntilDue)) continue;

    const timing =
      language === "hi-IN"
        ? daysUntilDue === 0
          ? "आज देय है"
          : `${daysUntilDue} दिन में देय है`
        : daysUntilDue === 0
          ? "is due today"
          : `is due in ${daysUntilDue} day${daysUntilDue === 1 ? "" : "s"}`;
    const amount = new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: 2,
    }).format(Number(payment.amount));
    const spokenAmount = new Intl.NumberFormat(language, {
      maximumFractionDigits: 2,
    }).format(Number(payment.amount));
    const spokenDueDate = new Intl.DateTimeFormat(language, {
      day: "numeric",
      month: "long",
      year: "numeric",
    }).format(parseLocalDate(dueDate));
    const dueDateLabel = new Intl.DateTimeFormat(language, {
      day: "numeric",
      month: "short",
      year: "numeric",
    }).format(parseLocalDate(dueDate));

    reminders.push({
      id: `${payment.id}-${dueDate}-${daysUntilDue}`,
      title:
        language === "hi-IN"
          ? `${payment.name} का भुगतान ${daysUntilDue === 0 ? "आज" : `${daysUntilDue} दिन में`}`
          : `${payment.name} due ${daysUntilDue === 0 ? "today" : `in ${daysUntilDue} days`}`,
      body:
        language === "hi-IN"
          ? `${amount} · ${payment.name}, ${dueDateLabel} को देय है।`
          : `${amount} · ${payment.name} ${timing} · ${dueDateLabel}.`,
      speech:
        language === "hi-IN"
          ? `भुगतान की याद दिलाना। ${payment.name}। राशि ${spokenAmount} रुपये। देय तारीख ${spokenDueDate} है। ${timing}।`
          : `Payment reminder. ${payment.name}. Amount ${spokenAmount} rupees. Due on ${spokenDueDate}. It ${timing}.`,
      dueDate,
      kind: "payment",
    });
  }

  const daysInMonth = new Date(
    today.getFullYear(),
    today.getMonth() + 1,
    0
  ).getDate();
  const daysToMonthEnd = daysInMonth - today.getDate();
  if (daysToMonthEnd <= 2) {
    const message =
      language === "hi-IN"
        ? daysToMonthEnd === 0
          ? "आज महीने का आखिरी दिन है। अपने खर्च पर एक नज़र डालें।"
          : `महीना खत्म होने में ${daysToMonthEnd} दिन बचे हैं। अपने खर्च पर एक नज़र डालें।`
        : daysToMonthEnd === 0
          ? "Today is the last day of the month. Take a moment to review your spending."
          : `${daysToMonthEnd} day${daysToMonthEnd === 1 ? "" : "s"} left this month. Take a moment to review your spending.`;
    reminders.push({
      id: `month-end-${todayString}`,
      title:
        language === "hi-IN" ? "महीने के अंत का हिसाब" : "Month-end check-in",
      body: message,
      speech: message,
      dueDate: todayString,
      kind: "month-end",
    });
  }

  return reminders;
}
