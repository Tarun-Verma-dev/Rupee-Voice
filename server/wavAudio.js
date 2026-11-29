const TARGET_SAMPLE_RATE = 16_000;

export function decodePcm16MonoWav(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 44) {
    throw new Error("Audio recording is missing or incomplete.");
  }
  if (
    buffer.toString("ascii", 0, 4) !== "RIFF" ||
    buffer.toString("ascii", 8, 12) !== "WAVE"
  ) {
    throw new Error("Recording must be a WAV audio file.");
  }

  let offset = 12;
  let format = null;
  let sampleRate = null;
  let channels = null;
  let bitsPerSample = null;
  let audioData = null;

  while (offset + 8 <= buffer.length) {
    const chunkName = buffer.toString("ascii", offset, offset + 4);
    const chunkSize = buffer.readUInt32LE(offset + 4);
    const chunkStart = offset + 8;
    const chunkEnd = chunkStart + chunkSize;
    if (chunkEnd > buffer.length) {
      throw new Error("Audio recording is truncated.");
    }

    if (chunkName === "fmt ") {
      if (chunkSize < 16) throw new Error("WAV format header is invalid.");
      format = buffer.readUInt16LE(chunkStart);
      channels = buffer.readUInt16LE(chunkStart + 2);
      sampleRate = buffer.readUInt32LE(chunkStart + 4);
      bitsPerSample = buffer.readUInt16LE(chunkStart + 14);
    } else if (chunkName === "data") {
      audioData = buffer.subarray(chunkStart, chunkEnd);
    }

    offset = chunkEnd + (chunkSize % 2);
  }

  if (format !== 1 || channels !== 1 || bitsPerSample !== 16) {
    throw new Error("Audio must be uncompressed, mono, 16-bit PCM.");
  }
  if (sampleRate !== TARGET_SAMPLE_RATE) {
    throw new Error("Audio sample rate must be 16 kHz.");
  }
  if (!audioData || audioData.length === 0 || audioData.length % 2 !== 0) {
    throw new Error("Audio recording contains no valid samples.");
  }

  const sampleCount = audioData.length / 2;
  const durationSeconds = sampleCount / TARGET_SAMPLE_RATE;
  if (durationSeconds > 35) {
    throw new Error("Recordings must be 35 seconds or shorter.");
  }

  const samples = new Float32Array(sampleCount);
  let squaredSampleTotal = 0;
  for (let index = 0; index < sampleCount; index += 1) {
    samples[index] = audioData.readInt16LE(index * 2) / 32768;
    squaredSampleTotal += samples[index] ** 2;
  }
  const rootMeanSquare = Math.sqrt(squaredSampleTotal / sampleCount);
  if (rootMeanSquare < 0.0001) {
    throw new Error("No speech audio detected. Speak closer to the microphone and record again.");
  }

  return { samples, sampleRate, durationSeconds };
}
