import assert from "node:assert/strict";
import test from "node:test";
import {
  cleanSpeechText,
  detectSpokenLanguage,
  getSpeechLanguageForReply,
  getVoiceForLanguage,
} from "./speech.js";

test("prefers an exact Hindi voice and never chooses English for Hindi", () => {
  const englishVoice = { name: "English", lang: "en-IN" };
  const hindiVoice = { name: "Hindi", lang: "hi-IN" };

  assert.equal(
    getVoiceForLanguage([englishVoice, hindiVoice], "hi-IN"),
    hindiVoice
  );
  assert.equal(getVoiceForLanguage([englishVoice], "hi-IN"), undefined);
});

test("falls back to another voice of the same language", () => {
  const hindiVoice = { name: "Hindi India", lang: "hi" };
  assert.equal(getVoiceForLanguage([hindiVoice], "hi-IN"), hindiVoice);
});

test("selects an Indian English voice for English", () => {
  const englishVoice = { name: "Indian English", lang: "en-IN" };
  assert.equal(getVoiceForLanguage([englishVoice], "en-IN"), englishVoice);
});

test("removes Markdown and decorative stars from spoken responses", () => {
  assert.equal(
    cleanSpeechText("Your **total** is ₹500. *Food* was largest. ★⭐🌟"),
    "Your total is ₹500. Food was largest."
  );
  assert.equal(cleanSpeechText("2 * 3"), "2 times 3");
});

test("detects Hindi, Hinglish, and English from spoken text", () => {
  assert.equal(
    detectSpokenLanguage("इस महीने कितना खर्च हुआ?", null, "hi-IN"),
    "hi-IN"
  );
  assert.equal(
    detectSpokenLanguage("इस महीने कितना खर्च हुआ?", "hi-IN", "en-IN"),
    "hinglish"
  );
  assert.equal(
    detectSpokenLanguage("Mera food pe kitna kharcha hua?", null, "en-IN"),
    "hinglish"
  );
  assert.equal(
    detectSpokenLanguage("मेरा food पर कितना खर्च हुआ?", "hi-IN", "en-IN"),
    "hinglish"
  );
  assert.equal(
    detectSpokenLanguage("How much did I spend on food?", null, "hi-IN"),
    "en-IN"
  );
});

test("chooses matching TTS speech language for Devanagari vs Latin replies", () => {
  assert.equal(
    getSpeechLanguageForReply("आपने इस महीने ₹500 खर्च किए।", "en-IN"),
    "hi-IN"
  );
  assert.equal(
    getSpeechLanguageForReply("Aapne is mahine ₹500 kharch kiye.", "hi-IN"),
    "en-IN"
  );
  assert.equal(
    getSpeechLanguageForReply("You spent ₹500 this month.", "hi-IN"),
    "en-IN"
  );
});
