import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const AUDIO_PACK_DIR = path.join(__dirname, "audio");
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
    .replace(/\binterview\b/gi, "inter-vyu")
    .replace(/\bremote\b/gi, "rimot");
}

export function fromTtsPhonetic(s) {
  return sanitizeNoDash(s)
    .replace(/\bSivi\b/gi, "CV")
    .replace(/si-vi/gi, "CV")
    .replace(/ha-er-de/gi, "HRD")
    .replace(/ha-er/gi, "HR")
    .replace(/a-te-es/gi, "ATS")
    .replace(/ling-in/gi, "LinkedIn")
    .replace(/pe-ka-we-te/gi, "PKWT")
    .replace(/i-vi-pi/gi, "EVP")
    .replace(/ke-pi-ai/gi, "KPI")
    .replace(/menejer/gi, "manajer")
    .replace(/inter-vyu/gi, "interview")
    .replace(/\brimot\b/gi, "remote");
}

async function callSingleTts(apiKey, promptText, voiceName = "Charon") {
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${TTS_MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: promptText }] }],
        generationConfig: {
          responseModalities: ["AUDIO"],
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName } },
          },
        },
      }),
      signal: AbortSignal.timeout(90000),
    }
  );
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(`Gemini TTS (${voiceName}): ${data?.error?.message || res.statusText}`);
  }
  const audioPart = (data?.candidates?.[0]?.content?.parts || []).find((p) => p?.inlineData?.data)?.inlineData;
  if (!audioPart) throw new Error("Respons Gemini TTS tidak berisi audio.");
  return audioPart;
}

/**
 * Calm, measured documentary storyteller (~127 WPM) modeled on Modal Cerita (vHlvwdyEhzg).
 * Single consistent voice (`Charon`) — zero jarring speaker switching!
 */
export async function generateGeminiTts(script, outWav, apiKey) {
  const spokenText = (script.ttsLines || [])
    .map((l) => toTtsPhonetic(l.text))
    .filter(Boolean)
    .join("\n");

  const actingHeader = `Bacakan narasi dokumenter pendek berbahasa Indonesia ini dengan tenang, hangat, jernih, dan penuh rasa ingin tahu — sekitar 125-135 kata per menit (seperti pencerita dewasa yang jujur, BUKAN pembaca berita TV kaku, BUKAN suara iklan bersemangat, BUKAN robot).

Arahan intonasi & pelafalan:
- Aksen Jakarta/urban natural dan luwes.
- Beri jeda napas pendek yang tenang di setiap tanda titik, koma, atau baris baru.
- Tekankan sedikit rasa kontras saat menyebut angka dan kalimat penutup pendek.
- Pelafalan singkatan natural Indonesia: "si-vi", "ha-er", "menejer", "a-te-es", "inter-vyu", "rimot".

Naskah:
${spokenText}`;

  let audioPart;
  try {
    audioPart = await callSingleTts(apiKey, actingHeader, "Charon");
  } catch (e1) {
    console.warn("TTS Charon attempt 1 gagal, fallback Kore:", e1.message);
    await new Promise((r) => setTimeout(r, 2000));
    audioPart = await callSingleTts(apiKey, actingHeader, "Kore");
  }

  const pcmPath = outWav.replace(/\.wav$/, ".pcm");
  fs.writeFileSync(pcmPath, Buffer.from(audioPart.data, "base64"));
  const sr = (String(audioPart.mimeType || "").match(/rate=(\d+)/) || [])[1] || "24000";
  execFileSync("ffmpeg", [
    "-y", "-hide_banner", "-loglevel", "error",
    "-f", "s16le", "-ar", sr, "-ac", "1", "-i", pcmPath,
    "-ar", "44100", "-ac", "1", outWav,
  ]);
  fs.rmSync(pcmPath, { force: true });

  const durStr = execFileSync(
    "ffprobe",
    ["-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", outWav],
    { encoding: "utf8" }
  ).trim();
  return Math.max(12, Math.min(44, parseFloat(durStr) || 28));
}

export function getStudioAudioAssets() {
  return {
    bgmDark: path.join(AUDIO_PACK_DIR, "bgm_dark.mp3"),
    bgmWarm: path.join(AUDIO_PACK_DIR, "bgm_warm.mp3"),
    sfxPop: path.join(AUDIO_PACK_DIR, "sfx_pop.mp3"),
    sfxWhoosh: path.join(AUDIO_PACK_DIR, "sfx_whoosh.mp3"),
    sfxClick: path.join(AUDIO_PACK_DIR, "sfx_click.mp3"),
    sfxChime: path.join(AUDIO_PACK_DIR, "sfx_chime.mp3"),
  };
}

export function buildWordsTimeline(script, speechDuration) {
  const entries = [];
  for (const line of script.ttsLines || []) {
    const words = fromTtsPhonetic(line.text).split(/\s+/).filter(Boolean);
    words.forEach((text, i) => entries.push({ text, endOfLine: i === words.length - 1 }));
  }
  const totalWeight = entries.reduce((s, w) => s + Math.max(2, w.text.length) + (w.endOfLine ? 4 : 0), 0) || 1;
  let cur = 0.08;
  const usable = Math.max(8, speechDuration - 0.35);
  return entries.map((w) => {
    const span = (Math.max(2, w.text.length) / totalWeight) * usable;
    const pause = w.endOfLine ? (4 / totalWeight) * usable : 0;
    const item = { text: w.text, start: Number(cur.toFixed(3)), end: Number((cur + span).toFixed(3)) };
    cur += span + pause;
    return item;
  });
}

/**
 * Mix documentary VO + subtle dual-mood Studio_Pack music + gentle editorial SFX into lightweight MP4.
 */
export function encodeWithStudioAudio({ framesDir, fps, voWav, duration, speechEnd, outMp4, sceneCount = 4 }) {
  const a = getStudioAudioAssets();
  const pivot = Number((speechEnd * 0.52).toFixed(2));
  const darkEnd = Number(Math.min(duration, pivot + 1.2).toFixed(2));
  const warmDelayMs = Math.round(Math.max(0, pivot - 0.8) * 1000);
  const warmLen = Number(Math.max(2, duration - pivot + 1.0).toFixed(2));
  const stepMs = Math.round((speechEnd / Math.max(2, sceneCount)) * 1000);
  const endMs = Math.round(speechEnd * 1000);

  const hasVo = voWav && fs.existsSync(voWav);
  const args = ["-y", "-hide_banner", "-loglevel", "error", "-framerate", String(fps), "-i", path.join(framesDir, "f_%05d.jpg")];

  if (hasVo) {
    args.push(
      "-i", voWav,       // 1
      "-i", a.bgmDark,   // 2
      "-i", a.bgmWarm,   // 3
      "-i", a.sfxWhoosh, // 4
      "-i", a.sfxClick,  // 5
      "-i", a.sfxChime,  // 6
      "-filter_complex",
      `[1:a]aresample=44100,pan=stereo|c0=c0|c1=c0,volume=1.35,apad=pad_dur=3.5,atrim=0:${duration.toFixed(2)}[vo];` +
      `[2:a]aresample=44100,aloop=loop=-1:size=2e+09,atrim=0:${darkEnd},afade=t=in:st=0:d=0.6,afade=t=out:st=${Math.max(0.5, darkEnd - 1.5).toFixed(2)}:d=1.5,volume=0.18[bd];` +
      `[3:a]aresample=44100,aloop=loop=-1:size=2e+09,atrim=0:${warmLen},adelay=${warmDelayMs}|${warmDelayMs},afade=t=in:st=${(warmDelayMs / 1000).toFixed(2)}:d=1.6,afade=t=out:st=${Math.max(1, duration - 2.0).toFixed(2)}:d=2.0,volume=0.18[bw];` +
      `[4:a]aresample=44100,asplit=2[w1r][w2r];` +
      `[w1r]volume=0.18,adelay=${stepMs}|${stepMs}[w1];[w2r]volume=0.22,adelay=${endMs}|${endMs}[w2];` +
      `[5:a]aresample=44100,volume=0.22,adelay=${stepMs * 2}|${stepMs * 2}[ck];` +
      `[6:a]aresample=44100,volume=0.28,adelay=${endMs + 150}|${endMs + 150}[ch];` +
      `[vo][bd][bw][w1][w2][ck][ch]amix=inputs=7:normalize=0:duration=first,loudnorm=I=-15:TP=-1.5:LRA=9[aout]`
    );
  } else {
    args.push(
      "-i", a.bgmDark,   // 1
      "-i", a.bgmWarm,   // 2
      "-i", a.sfxWhoosh, // 3
      "-i", a.sfxChime,  // 4
      "-filter_complex",
      `[1:a]aresample=44100,aloop=loop=-1:size=2e+09,atrim=0:${darkEnd},afade=t=in:st=0:d=0.6,afade=t=out:st=${Math.max(0.5, darkEnd - 1.5).toFixed(2)}:d=1.5,volume=0.45[bd];` +
      `[2:a]aresample=44100,aloop=loop=-1:size=2e+09,atrim=0:${warmLen},adelay=${warmDelayMs}|${warmDelayMs},afade=t=in:st=${(warmDelayMs / 1000).toFixed(2)}:d=1.6,afade=t=out:st=${Math.max(1, duration - 2.0).toFixed(2)}:d=2.0,volume=0.45[bw];` +
      `[3:a]aresample=44100,volume=0.24,adelay=${stepMs}|${stepMs}[w1];` +
      `[4:a]aresample=44100,volume=0.32,adelay=${endMs}|${endMs}[ch];` +
      `[bd][bw][w1][ch]amix=inputs=4:normalize=0:duration=longest,atrim=0:${duration.toFixed(2)},loudnorm=I=-16:TP=-1.5:LRA=8[aout]`
    );
  }

  args.push(
    "-map", "0:v", "-map", "[aout]",
    "-t", duration.toFixed(2),
    "-c:v", "libx264", "-preset", "medium", "-crf", "23", "-pix_fmt", "yuv420p",
    "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart",
    outMp4
  );
  execFileSync("ffmpeg", args);
}
