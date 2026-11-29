import { findAmount, splitEntries } from "./expenseParser.js";

const MONTHS = {
  jan: 0,
  feb: 1,
  mar: 2,
  apr: 3,
  may: 4,
  jun: 5,
  jul: 6,
  aug: 7,
  sep: 8,
  oct: 9,
  nov: 10,
  dec: 11,
};
const MONTH_PATTERN =
  "jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?";

function asDate(value) {
  if (value instanceof Date) return new Date(value.getTime());
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [year, month, day] = value.split("-").map(Number);
    return new Date(year, month - 1, day);
  }
  return new Date();
}

function localDateString(date) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

function nextDueDate(today, dueDay) {
  const year = today.getFullYear();
  const month = today.getMonth();
  const dayThisMonth = Math.min(dueDay, new Date(year, month + 1, 0).getDate());
  const thisMonth = new Date(year, month, dayThisMonth);
  if (thisMonth >= today) return localDateString(thisMonth);

  const nextMonthEnd = new Date(year, month + 2, 0).getDate();
  return localDateString(
    new Date(year, month + 1, Math.min(dueDay, nextMonthEnd))
  );
}

function getDueDay(phrase) {
  const match = phrase.match(
    /\b(?:on|by|due(?:\s+on)?)\s+(?:the\s+)?(\d{1,2})(?:st|nd|rd|th)?\b/i
  );
  if (match) {
    const day = Number(match[1]);
    return day >= 1 && day <= 31 ? day : null;
  }

  const hindiDate = phrase.match(/\b(\d{1,2})\s*(?:tarikh|tareekh| तारीख)\b/i);
  if (hindiDate) {
    const day = Number(hindiDate[1]);
    return day >= 1 && day <= 31 ? day : null;
  }

  return null;
}

function getExplicitDueDate(phrase, today) {
  const dayMonth = phrase.match(
    new RegExp(
      `\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?(${MONTH_PATTERN})(?:\\s+(\\d{4}))?\\b`,
      "i"
    )
  );
  const monthDay = phrase.match(
    new RegExp(
      `\\b(${MONTH_PATTERN})\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?\\b`,
      "i"
    )
  );
  const match = dayMonth ?? monthDay;
  if (!match) return null;

  const day = Number(dayMonth ? match[1] : match[2]);
  const monthText = (dayMonth ? match[2] : match[1]).slice(0, 3).toLowerCase();
  const month = MONTHS[monthText];
  const hasYear = Boolean(match[3]);
  let year = hasYear ? Number(match[3]) : today.getFullYear();
  let candidate = new Date(year, month, day);

  if (
    candidate.getFullYear() !== year ||
    candidate.getMonth() !== month ||
    candidate.getDate() !== day
  ) {
    return null;
  }

  if (!hasYear && candidate < new Date(today.getFullYear(), today.getMonth(), today.getDate())) {
    year += 1;
    candidate = new Date(year, month, day);
    if (
      candidate.getFullYear() !== year ||
      candidate.getMonth() !== month ||
      candidate.getDate() !== day
    ) {
      return null;
    }
  }

  return localDateString(candidate);
}

function getPaymentType(phrase) {
  if (/\bpayment\b/i.test(phrase)) return "Payment";
  if (/\bemi\b/i.test(phrase)) return "EMI";
  if (/\brecharge\b/i.test(phrase)) return "Recharge";
  if (/\brent\b/i.test(phrase)) return "Rent";
  if (/\belectricity\b/i.test(phrase)) return "Electricity";
  if (/\binternet\b/i.test(phrase)) return "Internet";
  if (/\binsurance\b/i.test(phrase)) return "Insurance";
  if (/\bsubscription\b/i.test(phrase)) return "Subscription";
  return "Bill";
}

function paymentName(phrase, amount) {
  const withoutAmount = `${phrase.slice(0, amount.start)} ${phrase.slice(amount.end)}`;
  const name = withoutAmount
    .replace(/\b(every|monthly|month|months|per|har|mahine|mahina|due|on|by|the|of|at|notify|remind|reminder|me|payment)\b/gi, " ")
    .replace(/\b\d{1,2}(?:st|nd|rd|th)?\b/gi, " ")
    .replace(new RegExp(`\\b(?:${MONTH_PATTERN})\\b`, "gi"), " ")
    .replace(/\b(tarikh|tareekh|तारीख)\b/gi, " ")
    .replace(/\b(rupees?|rupaye|rupay|rupiya|rs|inr|bucks)\b/gi, " ")
    .replace(/[₹$]/g, " ")
    .replace(/[^\p{L}\s'-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  return name || getPaymentType(phrase);
}

export function parsePaymentTranscript(transcript, date = new Date()) {
  const today = asDate(date);
  const payments = [];

  for (const phrase of splitEntries(transcript)) {
    if (
      !/\b(payment|emi|recharge|bill|rent|electricity|internet|insurance|subscription)\b/i.test(
        phrase
      )
    ) {
      continue;
    }

    const amount = findAmount(phrase);
    if (!amount) continue;

    const dueDay = getDueDay(phrase);
    const explicitDueDate = getExplicitDueDate(phrase, today);
    const type = getPaymentType(phrase);
    const recurring =
      type === "EMI" ||
      /\b(monthly|every\s+month|per\s+month|har\s+mahine|har\s+mahina|har\s+month)\b/i.test(
        phrase
      );

    payments.push({
      amount: Math.round(amount.amount * 100) / 100,
      name: paymentName(phrase, amount),
      type,
      recurring,
      dueDay: recurring ? dueDay : null,
      dueDate:
        explicitDueDate ??
        (dueDay ? nextDueDate(today, dueDay) : localDateString(today)),
    });
  }

  return payments;
}
