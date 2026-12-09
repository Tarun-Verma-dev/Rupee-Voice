const PROMPTS = {
  en: [
    {
      question: "How was your day? Anything good or difficult you'd like to share?",
      placeholder: "e.g. It was a busy day...",
      answerKey: "day",
    },
    {
      question:
        "What did you spend today? Try chai 20 rupees and bus 30 rupees. I'll ask before saving anything.",
      placeholder: "e.g. chai 20 rupees and bus 30 rupees",
      answerKey: "spending",
    },
    {
      question: "What are your plans or money goals for this month?",
      placeholder: "e.g. Save for a trip and stay within my food budget",
      answerKey: "monthPlans",
    },
    {
      question:
        "Any upcoming bills to add? Include the name, amount, and due date, for example electricity bill 1200 due on 12th.",
      placeholder: "e.g. electricity bill 1200 due on 12th",
      answerKey: "bills",
    },
  ],
  hi: [
    {
      question: "आपका दिन कैसा रहा? कोई अच्छी या मुश्किल बात बताना चाहेंगे?",
      placeholder: "जैसे: आज का दिन अच्छा और व्यस्त था…",
      answerKey: "day",
    },
    {
      question:
        "आज आपने क्या खर्च किया? जैसे: चाय 20 रुपये और बस 30 रुपये। सेव करने से पहले मैं पूछूँगा।",
      placeholder: "जैसे: चाय 20 रुपये और बस 30 रुपये",
      answerKey: "spending",
    },
    {
      question: "इस महीने के लिए आपके क्या प्लान या बचत के लक्ष्य हैं?",
      placeholder: "जैसे: यात्रा के लिए बचत करनी है",
      answerKey: "monthPlans",
    },
    {
      question:
        "क्या कोई आने वाला बिल जोड़ना है? नाम, रकम और तारीख लिखें, जैसे: बिजली का बिल 1200 रुपये, 12 तारीख को।",
      placeholder: "जैसे: बिजली का बिल 1200 रुपये, 12 तारीख को",
      answerKey: "bills",
    },
  ],
};

export function getDailyCheckInPrompt(step, language = "en-IN") {
  const prompts = language === "hi-IN" ? PROMPTS.hi : PROMPTS.en;
  return prompts[step] ?? null;
}

export function upsertDailyCheckIn(checkIns, checkIn) {
  if (!Array.isArray(checkIns)) {
    throw new TypeError("Daily check-ins must be an array.");
  }
  if (!checkIn || typeof checkIn.date !== "string") {
    throw new TypeError("A daily check-in must have a date.");
  }
  if (
    checkIns.some(
      (entry) => !entry || typeof entry.date !== "string"
    )
  ) {
    throw new TypeError("Saved daily check-ins must have a date.");
  }

  return [
    checkIn,
    ...checkIns.filter((entry) => entry?.date !== checkIn.date),
  ].sort((left, right) => right.date.localeCompare(left.date));
}
