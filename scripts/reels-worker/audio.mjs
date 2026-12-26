import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const TTS_MODEL = "gemini-2.5-flash-preview-tts";

export function sanitizeNoDash(s) {
  return String(s || "")
    .replace(/\u2014|\u2013/g, ", ")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*\n]+)\*/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

export function sanitizeCaption(s) {
  return String(s || "")
    .replace(/\u2014|\u2013/g, ", ")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*\n]+)\*/g, "$1")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function toTtsPhonetic(s) {
  return sanitizeNoDash(s)
    .replace(/\bHRD\b/g, "ha-er-de")
    .replace(/\bHR\b/g, "ha-er")
    .replace(/\bCV\b/g, "si-vi")
    .replace(/\bATS\b/g, "a-te-es")
    .replace(/\bLinkedIn\b/gi, "ling-in")
    .replace(/\bPKWT\b/g, "pe-ka-we-te")
    .replace(/\bEVP\b/g, "i-vi-pi")
    .replace(/\bKPI\b/g, "ke-pi-ai")
    .replace(/\bmanajer\b/gi, "menejer")
    .replace(/\binterview\b/gi, "inter-vyu");
}

export function fromTtsPhonetic(s) {
  return sanitizeNoDash(s)
    .replace(/ha-er-de/gi, "HRD")
    .replace(/ha-er/gi, "HR")
    .replace(/si-vi/gi, "CV")
    .replace(/a-te-es/gi, "ATS")
    .replace(/ling-in/gi, "LinkedIn")
    .replace(/pe-ka-we-te/gi, "PKWT")
    .replace(/i-vi-pi/gi, "EVP")
    .replace(/ke-pi-ai/gi, "KPI")
    .replace(/menejer/gi, "manajer")
    .replace(/inter-vyu/gi, "interview");
}

async function callTtsApi(apiKey, promptText, multiSpeaker) {
  const speechConfig = multiSpeaker
    ? {
        multiSpeakerVoiceConfig: {
          speakerVoiceConfigs: [
            { speaker: "PakHendra", voiceConfig: { prebuiltVoiceConfig: { voiceName: "Charon" } } },
            { speaker: "Narator", voiceConfig: { prebuiltVoiceConfig: { voiceName: "Kore" } } },
          ],
        },
      }
    : {
        voiceConfig: { prebuiltVoiceConfig: { voiceName: "Kore" } },
      };

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${TTS_MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: promptText }] }],
        generationConfig: {
          responseModalities: ["AUDIO"],
          speechConfig,
        },
      }),
      signal: AbortSignal.timeout(90000),
    }
  );
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(`Gemini TTS (${multiSpeaker ? "multi" : "single"}): ${data?.error?.message || res.statusText}`);
    err.status = res.status;
    throw err;
  }
  const audioPart = (data?.candidates?.[0]?.content?.parts || []).find((p) => p?.inlineData?.data)?.inlineData;
  if (!audioPart) throw new Error("Respons Gemini TTS tidak berisi audio.");
  return audioPart;
}

export async function generateGeminiTts(script, outWav, apiKey) {
  const transcriptMulti = script.ttsLines
    .map((l) => `${l.speaker === "PakHendra" ? "PakHendra" : "Narator"}: ${toTtsPhonetic(l.text)}`)
    .join("\n");
  const transcriptSingle = script.ttsLines
    .map((l) => toTtsPhonetic(l.text))
    .join(" ");

  const actingHeader = `Bacakan naskah Reels karier berbahasa Indonesia berikut dengan SANGAT NATURAL seperti pendongeng manusia asli (BUKAN robot, BUKAN pembaca berita).
Arahan akting:
- Aksen Jakarta/urban luwes, hangat, dan tajam saat bagian hook.
- Jaga pelafalan singkatan Indonesia natural ("si-vi", "ha-er", "menejer", "a-te-es", "inter-vyu").
- PakHendra: pria dewasa berwibawa, tegas di pembuka, hangat di penutup.
- Narator: suara hidup, berjeda napas pendek di kalimat penting, tidak terburu-buru.`;

  let audioPart;
  try {
    audioPart = await callTtsApi(apiKey, `${actingHeader}\n\nNaskah:\n${transcriptMulti}`, true);
  } catch (e1) {
    console.warn("TTS multi-speaker attempt 1 gagal, retry...", e1.message);
    await new Promise((r) => setTimeout(r, 2500));
    try {
      audioPart = await callTtsApi(apiKey, `${actingHeader}\n\nNaskah:\n${transcriptMulti}`, true);
    } catch (e2) {
      console.warn("TTS multi-speaker gagal, fallback single-speaker Kore:", e2.message);
      audioPart = await callTtsApi(apiKey, `${actingHeader}\n\nNaskah:\n${transcriptSingle}`, false);
    }
  }

  const pcmPath = outWav.replace(/\.wav$/, ".pcm");
  fs.writeFileSync(pcmPath, Buffer.from(audioPart.data, "base64"));
  const sr = (String(audioPart.mimeType || "").match(/rate=(\d+)/) || [])[1] || "24000";
  execFileSync("ffmpeg", [
    "-y", "-hide_banner", "-loglevel", "error",
    "-f", "s16le", "-ar", sr, "-ac", "1", "-i", pcmPath,
    "-ar", "44100", "-ac", "2", outWav,
  ]);
  fs.rmSync(pcmPath, { force: true });

  const durStr = execFileSync(
    "ffprobe",
    ["-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", outWav],
    { encoding: "utf8" }
  ).trim();
  return Math.max(12, Math.min(42, parseFloat(durStr) || 24));
}

function writeWavStereo(filePath, left, right, sr = 44100) {
  const len = left.length;
  const buf = Buffer.alloc(44 + len * 4);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + len * 4, 4);
  buf.write("WAVE", 8);
  buf.write("fmt ", 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(sr, 24);
  buf.writeUInt32LE(sr * 4, 28);
  buf.writeUInt16LE(4, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(len * 4, 40);
  for (let i = 0; i < len; i++) {
    buf.writeInt16LE(Math.round(Math.max(-0.92, Math.min(0.92, left[i])) * 32767), 44 + i * 4);
    buf.writeInt16LE(Math.round(Math.max(-0.92, Math.min(0.92, right[i])) * 32767), 46 + i * 4);
  }
  fs.writeFileSync(filePath, buf);
}

function addNote(L, R, sr, t0, freq, dur, amp, decay, pan = 0, harmonic = 0.22) {
  const i0 = Math.floor(t0 * sr);
  const count = Math.floor(dur * sr);
  const gl = Math.sqrt(0.5 * (1 - pan));
  const gr = Math.sqrt(0.5 * (1 + pan));
  for (let k = 0; k < count; k++) {
    const idx = i0 + k;
    if (idx >= L.length) break;
    const tt = k / sr;
    const env = Math.min(1, tt / 0.008) * Math.exp(-tt * decay);
    const val = (
      Math.sin(2 * Math.PI * freq * tt) +
      harmonic * Math.sin(2 * Math.PI * freq * 2 * tt) * Math.exp(-tt * 9) +
      0.06 * Math.sin(2 * Math.PI * freq * 3 * tt) * Math.exp(-tt * 14)
    ) * env * amp;
    L[idx] += val * gl;
    R[idx] += val * gr;
  }
}

export function generateBgmAndSfx(workDir, duration, engine) {
  const sr = 44100;
  const n = Math.ceil((duration + 0.5) * sr);
  const L = new Float32Array(n);
  const R = new Float32Array(n);

  const minor = [220, 261.63, 293.66, 261.63, 220, 196, 246.94, 220];
  const major = [261.63, 329.63, 392, 523.25, 392, 440, 523.25, 659.25];
  const somber = [196, 233.08, 261.63, 233.08, 174.61, 207.65, 233.08, 196];

  const isDark = engine === "dark_spotlight";
  const isDoc = engine === "editorial_cutaway";
  const stepSec = isDark ? 0.36 : isDoc ? 0.25 : 0.27;
  const turnPoint = duration * (engine === "diorama_3d" ? 0.46 : 0.55);

  let step = 0;
  for (let t = 0; t < duration; t += stepSec) {
    const fade = Math.max(0.22, 1 - Math.max(0, t - (duration - 2.4)) / 2.4);
    const seq = isDark ? somber : t < turnPoint ? minor : major;
    const freq = seq[step % seq.length];
    const pan = step % 2 === 0 ? -0.24 : 0.24;
    addNote(L, R, sr, t, freq, isDark ? 0.65 : 0.38, (isDark ? 0.055 : 0.068) * fade, isDark ? 3.8 : 6.4, pan, isDoc ? 0.14 : 0.24);
    if (step % 4 === 0) {
      addNote(L, R, sr, t, freq * 0.5, 0.56, 0.058 * fade, 4.2, 0, 0.1);
    }
    step++;
  }

  // Subtle ambient rain noise bed for dark_spotlight
  if (isDark) {
    let seed = 1337;
    for (let i = 0; i < n; i++) {
      seed = (seed * 16807) % 2147483647;
      const noise = (seed / 2147483647) * 2 - 1;
      const env = i < sr ? i / sr : 1;
      L[i] += noise * 0.012 * env;
      R[i] += noise * 0.012 * env;
    }
  }

  const bgmPath = path.join(workDir, "bgm.wav");
  writeWavStereo(bgmPath, L, R, sr);

  // Tactile Pop Click
  const popLen = Math.floor(0.12 * sr);
  const pop = new Float32Array(popLen);
  for (let i = 0; i < popLen; i++) {
    const t = i / sr;
    pop[i] = Math.sin(2 * Math.PI * (680 - t * 2400) * t) * Math.exp(-t * 30) * 0.5;
  }
  const popPath = path.join(workDir, "pop.wav");
  writeWavStereo(popPath, pop, pop, sr);

  // Crisp Whoosh
  const whLen = Math.floor(0.32 * sr);
  const whL = new Float32Array(whLen);
  const whR = new Float32Array(whLen);
  let ws = 919;
  for (let i = 0; i < whLen; i++) {
    const t = i / (whLen - 1);
    ws = (ws * 48271) % 2147483647;
    const raw = (ws / 2147483647) * 2 - 1;
    const env = Math.sin(Math.PI * t) * 0.28;
    whL[i] = raw * env * (1 - t * 0.5);
    whR[i] = raw * env * (0.5 + t * 0.5);
  }
  const whooshPath = path.join(workDir, "whoosh.wav");
  writeWavStereo(whooshPath, whL, whR, sr);

  // Sub Drop
  const subLen = Math.floor(0.55 * sr);
  const sub = new Float32Array(subLen);
  for (let i = 0; i < subLen; i++) {
    const t = i / sr;
    sub[i] = Math.sin(2 * Math.PI * (120 * Math.exp(-t * 3.8) + 36) * t) * Math.exp(-t * 5.2) * 0.52;
  }
  const subPath = path.join(workDir, "sub_drop.wav");
  writeWavStereo(subPath, sub, sub, sr);

  // Warm Chime Ding
  const dingLen = Math.floor(0.75 * sr);
  const ding = new Float32Array(dingLen);
  for (let i = 0; i < dingLen; i++) {
    const t = i / sr;
    ding[i] = (Math.sin(2 * Math.PI * 1046.5 * t) * 0.45 + Math.sin(2 * Math.PI * 1568 * t) * 0.30) * Math.exp(-t * 5) * 0.42;
  }
  const dingPath = path.join(workDir, "ding.wav");
  writeWavStereo(dingPath, ding, ding, sr);

  return { bgmPath, popPath, whooshPath, subPath, dingPath };
}

export function buildWordsTimeline(script, speechDuration) {
  const allWords = script.ttsLines
    .flatMap((l) => fromTtsPhonetic(l.text).split(/\s+/))
    .filter(Boolean);
  const totalChars = allWords.reduce((s, w) => s + Math.max(2, w.length), 0) || 1;
  let cur = 0.08;
  const usable = Math.max(8, speechDuration - 0.35);
  return allWords.map((text) => {
    const span = (Math.max(2, text.length) / totalChars) * usable;
    const item = { text, start: Number(cur.toFixed(3)), end: Number((cur + span).toFixed(3)) };
    cur += span;
    return item;
  });
}
