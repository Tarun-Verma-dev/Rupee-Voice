import { useEffect, useState } from "react";

export function useSpeechVoices() {
  const [voices, setVoices] = useState([]);

  useEffect(() => {
    if (!("speechSynthesis" in window)) return undefined;

    const updateVoices = () => {
      setVoices(window.speechSynthesis.getVoices());
    };

    updateVoices();
    window.speechSynthesis.addEventListener("voiceschanged", updateVoices);
    return () => {
      window.speechSynthesis.removeEventListener("voiceschanged", updateVoices);
    };
  }, []);

  return voices;
}

export function getVoiceForLanguage(voices, language) {
  const languagePrefix = language.split("-")[0].toLowerCase();
  const matchingVoices = voices.filter(
    (voice) =>
      typeof voice.lang === "string" &&
      voice.lang.toLowerCase().split("-")[0] === languagePrefix
  );
  return (
    matchingVoices.find(
      (voice) => voice.lang.toLowerCase() === language.toLowerCase()
    ) ?? matchingVoices[0]
  );
}

export function cleanSpeechText(text) {
  return String(text ?? "")
    .replace(/(\d)\s*\*\s*(\d)/g, "$1 times $2")
    .replace(/[*•★☆⭐🌟🌠✨✦✧💫]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function configureSpeechUtterance(utterance, language, voices) {
  utterance.text = cleanSpeechText(utterance.text);
  utterance.lang = language;
  const voice = getVoiceForLanguage(voices, language);
  if (voice) utterance.voice = voice;
}

const HINGLISH_WORDS = new Set([
  "aaj",
  "abhi",
  "apna",
  "apne",
  "aur",
  "bata",
  "batao",
  "chahiye",
  "dekho",
  "dikhana",
  "dikhao",
  "haan",
  "hai",
  "hain",
  "hua",
  "hui",
  "hue",
  "iska",
  "is",
  "itna",
  "kab",
  "kaise",
  "kal",
  "kam",
  "karna",
  "karo",
  "kharch",
  "kharcha",
  "kharchhe",
  "kitna",
  "kitne",
  "kitni",
  "kya",
  "kyu",
  "kyun",
  "mahina",
  "mahine",
  "mein",
  "mera",
  "mere",
  "meri",
  "mujhe",
  "nahi",
  "paise",
  "paisa",
  "rupaye",
  "rupee",
  "sabse",
  "samjhao",
  "tak",
  "tera",
  "tum",
  "zyada",
]);

export function detectSpokenLanguage(
  text,
  detectedCode = null,
  fallbackLanguage = "en-IN"
) {
  const value = String(text ?? "").trim();
  if (!value) return fallbackLanguage;

  const hasDevanagari = /[\u0900-\u097F]/.test(value);
  const hasLatin = /[a-zA-Z]/.test(value);

  if (hasDevanagari && hasLatin) {
    return "hinglish";
  }
  if (hasDevanagari) {
    return fallbackLanguage === "en-IN" ? "hinglish" : "hi-IN";
  }
  if (hasLatin) {
    const words = value.toLowerCase().match(/[a-z]+/g) ?? [];
    const hinglishMatches = words.filter((word) => HINGLISH_WORDS.has(word));
    if (
      hinglishMatches.length >= 2 ||
      (hinglishMatches.length === 1 && detectedCode === "hi-IN") ||
      words.some((w) =>
        [
          "kitna",
          "kitne",
          "kitni",
          "kharcha",
          "kharch",
          "batao",
          "rupaye",
          "paisa",
          "paise",
          "mahine",
          "mujhe",
          "kaise",
          "kyun",
        ].includes(w)
      )
    ) {
      return "hinglish";
    }
    if (detectedCode === "hi-IN") {
      return "hinglish";
    }
    return "en-IN";
  }

  if (detectedCode === "hi-IN" || detectedCode === "en-IN") {
    return detectedCode;
  }
  return fallbackLanguage;
}

export function getSpeechLanguageForReply(
  replyText,
  fallbackLanguage = "en-IN"
) {
  const value = String(replyText ?? "");
  if (/[\u0900-\u097F]/.test(value)) {
    return "hi-IN";
  }
  if (/[a-zA-Z]/.test(value)) {
    return "en-IN";
  }
  return fallbackLanguage;
}
