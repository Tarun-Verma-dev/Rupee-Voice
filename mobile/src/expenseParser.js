const NUMBER_WORDS = {
  zero: 0,
  shunya: 0,
  ek: 1,
  aik: 1,
  one: 1,
  do: 2,
  two: 2,
  teen: 3,
  tin: 3,
  three: 3,
  char: 4,
  chaar: 4,
  four: 4,
  paanch: 5,
  panch: 5,
  five: 5,
  chhe: 6,
  che: 6,
  six: 6,
  saat: 7,
  sat: 7,
  seven: 7,
  aath: 8,
  ath: 8,
  eight: 8,
  nau: 9,
  nine: 9,
  das: 10,
  ten: 10,
  gyarah: 11,
  barah: 12,
  terah: 13,
  chaudah: 14,
  pandrah: 15,
  solah: 16,
  satrah: 17,
  atharah: 18,
  unnis: 19,
  bees: 20,
  bis: 20,
  twenty: 20,
  ikkis: 21,
  bais: 22,
  teis: 23,
  chaubis: 24,
  pachis: 25,
  tees: 30,
  paintis: 35,
  chalis: 40,
  pachas: 50,
  saath: 60,
  sattar: 70,
  assi: 80,
  nabbe: 90,
  sau: 100,
  hundred: 100,
  hazaar: 1000,
  hazar: 1000,
  hajar: 1000,
  thousand: 1000,
  dedh: 1.5,
  adha: 0.5,
  aadha: 0.5,
  dhai: 2.5,
  sava: 1.25,
  sawa: 1.25,
  एक: 1,
  दो: 2,
  तीन: 3,
  चार: 4,
  पाँच: 5,
  पांच: 5,
  छह: 6,
  छः: 6,
  सात: 7,
  आठ: 8,
  नौ: 9,
  दस: 10,
  ग्यारह: 11,
  बारह: 12,
  तेरह: 13,
  चौदह: 14,
  पंद्रह: 15,
  सोलह: 16,
  सत्रह: 17,
  अठारह: 18,
  उन्नीस: 19,
  बीस: 20,
  इक्कीस: 21,
  बाईस: 22,
  तेईस: 23,
  चौबीस: 24,
  पच्चीस: 25,
  तीस: 30,
  चालीस: 40,
  पचास: 50,
  साठ: 60,
  सत्तर: 70,
  अस्सी: 80,
  नब्बे: 90,
  सौ: 100,
  हजार: 1000,
  हज़ार: 1000,
  डेढ़: 1.5,
  आधा: 0.5,
  ढाई: 2.5,
  सवा: 1.25,
};

const CATEGORIES = [
  {
    name: "Food & drink",
    words: [
      "chai",
      "tea",
      "coffee",
      "lunch",
      "dinner",
      "breakfast",
      "snack",
      "samosa",
      "food",
      "khana",
      "खाना",
      "nashta",
      "नाश्ता",
      "चाय",
      "कॉफी",
      "समोसा",
      "restaurant",
    ],
  },
  {
    name: "Groceries",
    words: [
      "grocery",
      "groceries",
      "sabzi",
      "vegetable",
      "vegetables",
      "doodh",
      "दूध",
      "milk",
      "atta",
      "आटा",
      "सब्ज़ी",
      "सब्जी",
      "kirana",
    ],
  },
  {
    name: "Transport",
    words: ["auto", "cab", "ola", "uber", "petrol", "bus", "metro", "taxi"],
  },
  {
    name: "Bills",
    words: ["bill", "recharge", "electricity", "emi", "rent", "internet"],
  },
  {
    name: "Shopping",
    words: ["shopping", "clothes", "shirt", "shoes", "amazon", "purchase"],
  },
  {
    name: "Health",
    words: ["medicine", "doctor", "hospital", "pharmacy", "dawai"],
  },
];

const ITEM_FILLERS = new Set([
  "a",
  "an",
  "and",
  "for",
  "i",
  "on",
  "of",
  "spent",
  "spend",
  "paid",
  "pay",
  "rupee",
  "rupees",
  "rs",
  "inr",
  "rupaye",
  "rupay",
  "rupiya",
  "rupaye",
  "ka",
  "ki",
  "ke",
  "pe",
  "par",
  "per",
  "with",
  "mein",
  "me",
  "aaj",
  "today",
  "kal",
  "yesterday",
  "tomorrow",
  "kharch",
  "kiya",
  "kiye",
  "kharche",
  "rupees",
  "bucks",
]);

const DAY_WORDS = new Set([
  "today",
  "aaj",
  "yesterday",
  "kal",
  "tomorrow",
  "parso",
]);

function localDateString(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function asDate(value) {
  if (value instanceof Date) return new Date(value.getTime());
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [year, month, day] = value.split("-").map(Number);
    return new Date(year, month - 1, day);
  }
  return new Date();
}

function addDays(date, amount) {
  const next = new Date(date.getTime());
  next.setDate(next.getDate() + amount);
  return next;
}

function parseDate(text, today) {
  const lower = text.toLowerCase();
  if (/\b(today|aaj)\b/.test(lower)) return localDateString(today);
  if (/\b(yesterday|kal)\b/.test(lower)) {
    return localDateString(addDays(today, -1));
  }
  if (/\b(tomorrow|parso)\b/.test(lower)) {
    return localDateString(addDays(today, 1));
  }

  const numericDate = lower.match(/\b(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?\b/);
  if (numericDate) {
    const day = Number(numericDate[1]);
    const month = Number(numericDate[2]);
    let year = numericDate[3] ? Number(numericDate[3]) : today.getFullYear();
    if (year < 100) year += 2000;
    const candidate = new Date(year, month - 1, day);
    if (
      candidate.getFullYear() === year &&
      candidate.getMonth() === month - 1 &&
      candidate.getDate() === day
    ) {
      return localDateString(candidate);
    }
  }

  return localDateString(today);
}

function tokenize(text) {
  return Array.from(
    text.matchAll(
      /[0-9\u0966-\u096f][0-9\u0966-\u096f,]*(?:\.[0-9\u0966-\u096f]+)?|[\p{L}\p{M}]+/gu
    ),
    (match) => ({
      value: match[0]
        .toLowerCase()
        .replace(/[०-९]/g, (digit) =>
          String(digit.charCodeAt(0) - "०".charCodeAt(0))
        ),
      start: match.index,
      end: match.index + match[0].length,
    })
  );
}

function numberValue(token) {
  if (/^\d[\d,]*(?:\.\d+)?$/.test(token)) {
    return Number(token.replaceAll(",", ""));
  }
  return Object.hasOwn(NUMBER_WORDS, token) ? NUMBER_WORDS[token] : null;
}

export function findAmount(text) {
  const tokens = tokenize(text);

  for (let index = 0; index < tokens.length; index += 1) {
    const firstValue = numberValue(tokens[index].value);
    if (firstValue === null) continue;

    let total = 0;
    let current = firstValue;
    let endIndex = index;
    let cursor = index + 1;
    let consumed = 1;

    while (cursor < tokens.length) {
      const next = tokens[cursor];
      const nextValue = numberValue(next.value);
      if (nextValue === null) break;
      endIndex = cursor;
      consumed += 1;

      if (nextValue === 100 || nextValue === 1000) {
        total += current * nextValue;
        current = 0;
      } else {
        current += nextValue;
      }
      cursor += 1;
    }

    const amount = total + current;
    if (amount <= 0) continue;

    return {
      amount,
      start: tokens[index].start,
      end: tokens[endIndex].end,
      consumed,
    };
  }

  return null;
}

function inferCategory(item) {
  const words = new Set(item.toLowerCase().split(/[^\p{L}\p{M}]+/u));
  const match = CATEGORIES.find((category) =>
    category.words.some((word) => words.has(word))
  );
  return match?.name ?? "Other";
}

function inferItem(text, amount) {
  const withoutAmount = `${text.slice(0, amount.start)} ${text.slice(amount.end)}`;
  const cleaned = withoutAmount
    .replace(/[₹$]/g, " ")
    .replace(/\b\d+(?:[.,]\d+)?\b/g, " ")
    .replace(/\b(today|aaj|yesterday|kal|tomorrow|parso)\b/gi, " ")
    .replace(/\b\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?\b/gi, " ")
    .replace(/\b(spent|spend|paid|pay|kharch|kiya|kiye|kharche)\b/gi, " ")
    .replace(/\b(rupees?|rupaye|rupay|rupiya|rs|inr|bucks)\b/gi, " ")
    .replace(/\b(and|then|aur|phir|for|on|a|an|ka|ki|ke|pe|par|per|mein|me|of|with)\b/gi, " ")
    .replace(/(?:^|\s)(?:पर|पे|में|को|रुपये?|रुपया|रुपए|रूपये|रूपया|आज|कल|खर्च|किया|की|का|के)(?=\s|$)/gu, " ")
    .replace(/[^\p{L}\p{M}\s'-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

  const meaningfulWords = cleaned
    .split(" ")
    .filter((word) => word && !ITEM_FILLERS.has(word.toLowerCase()));
  return meaningfulWords.join(" ") || "Expense";
}

export function splitEntries(text) {
  return text
    .split(/\b(?:and|then|aur|phir)\b/gi)
    .map((entry) => entry.trim())
    .filter(Boolean);
}

export function parseExpenseTranscript(transcript, date = new Date()) {
  const today = asDate(date);
  const entries = [];

  for (const phrase of splitEntries(transcript)) {
    if (/\b(emi|recharge|bill|electricity|rent|insurance|subscription)\b/i.test(phrase)) {
      continue;
    }

    const amount = findAmount(phrase);
    if (!amount) continue;

    const item = inferItem(phrase, amount);
    entries.push({
      amount: Math.round(amount.amount * 100) / 100,
      item,
      category: inferCategory(item),
      date: parseDate(phrase, today),
    });
  }

  return entries;
}
