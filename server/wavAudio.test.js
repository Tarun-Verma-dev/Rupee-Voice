import assert from "node:assert/strict";
import test from "node:test";
import { decodePcm16MonoWav } from "./wavAudio.js";

function createWav(samples = [0, 16384, -16384]) {
  const dataLength = samples.length * 2;
  const buffer = Buffer.alloc(44 + dataLength);
  buffer.write("RIFF", 0);
  buffer.writeUInt32LE(36 + dataLength, 4);
  buffer.write("WAVE", 8);
  buffer.write("fmt ", 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(16000, 24);
  buffer.writeUInt32LE(32000, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write("data", 36);
  buffer.writeUInt32LE(dataLength, 40);
  samples.forEach((sample, index) => buffer.writeInt16LE(sample, 44 + index * 2));
  return buffer;
}

test("decodes 16 kHz mono PCM WAV into normalized float samples", () => {
  const decoded = decodePcm16MonoWav(createWav());
  assert.deepEqual(Array.from(decoded.samples), [0, 0.5, -0.5]);
  assert.equal(decoded.sampleRate, 16000);
  assert.equal(decoded.durationSeconds, 3 / 16000);
});

test("rejects incomplete or invalid audio", () => {
  assert.throws(() => decodePcm16MonoWav(Buffer.from("bad")), /missing or incomplete/);
  assert.throws(
    () => decodePcm16MonoWav(Buffer.from(createWav()).subarray(0, 45)),
    /truncated/
  );
});

test("rejects recordings with no audible signal", () => {
  assert.throws(
    () => decodePcm16MonoWav(createWav([0, 0, 0])),
    /No speech audio detected/
  );
});
