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
