#!/usr/bin/env node
/**
 * Autonomous IG Reels Drama Mini Worker for @catatancompany (100% Free Cloud — GitHub Actions)
 * Pipeline:
 * 1. Pick target segment from 6 CareerCoach AI market segments (incl. Remote Job & Overseas/Visa)
 * 2. Gemini writes mini-drama script JSON + automatic Quality Gate (zero em-dash, no fake stats)
 * 3. Gemini TTS Multi-Speaker (Charon + Kore + acting direction + local ID pronunciation)
 * 4. Synthesize copyright-free playful marimba/pizzicato BGM + SFX WAVs
 * 5. Render 1080x1920 30fps full-motion 2D SVG Newsprint & Brick animation via Chrome/Chromium CDP
 * 6. Mux H.264/AAC MP4 with FFmpeg -> Upload via Vercel signed URL -> Publish IG Reels -> Auto-cleanup
 */

import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const APP_URL = (process.env.APP_URL || "").replace(/\/$/, "");
const CRON_SECRET = (process.env.CRON_SECRET || "").trim();
const GEMINI_API_KEY = (process.env.GEMINI_API_KEY || "").trim();
const SLOT = process.env.REELS_SLOT || "manual";
const DRY_RUN = process.env.DRY_RUN === "1";

if (!GEMINI_API_KEY) {
  throw new Error("GEMINI_API_KEY belum diset di GitHub Secrets.");
}
if (!DRY_RUN && (!APP_URL || !CRON_SECRET)) {
  throw new Error("APP_URL atau CRON_SECRET belum diset di GitHub Secrets.");
}

const SEGMENTS = [
  { key: "fresh_grad", label: "Fresh Graduate / CV Kosong", focus: "Bukti 3 proyek nyata 1 halaman & CV ATS" },
  { key: "jobseeker_stuck", label: "Jobseeker Mentok / Apply Sepi", focus: "CV terlalu berat / email kosong / job fit score" },
  { key: "career_switcher", label: "Career Switcher / Pindah Jalur", focus: "Portofolio mini & narasi transisi skill relevan" },
  { key: "remote_job", label: "Remote Job Global", focus: "CV standar global & cara lolos screening kerja remote" },
  { key: "overseas_visa", label: "Kerja Luar Negeri & Sponsor Visa", focus: "Kesiapan pindah ke luar negeri & cek peluang visa sponsorship" },
  { key: "job_scam_interview", label: "Job Scam & Interview User", focus: "Deteksi loker bodong & simulasi interview pakai suara" },
];

const TEXT_MODELS = ["gemini-3.5-flash-lite", "gemini-flash-latest", "gemini-3.1-flash-lite"];
const TTS_MODEL = "gemini-2.5-flash-preview-tts";

function sanitizeNoDash(s) {
  return String(s || "")
    .replace(/\u2014|\u2013/g, ",")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .trim();
}

async function callGeminiJson(prompt) {
  let lastErr = "Gemini gagal merespons.";
  for (const model of TEXT_MODELS) {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(GEMINI_API_KEY)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.9, responseMimeType: "application/json" },
        }),
      }
    );
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      lastErr = json?.error?.message || `${model}: HTTP ${res.status}`;
      continue;
    }
    const raw = json?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    if (!raw) {
      lastErr = `${model}: respons kosong`;
      continue;
    }
    return JSON.parse(raw);
  }
  throw new Error(lastErr);
}

async function generateScript(seg) {
  const dayOfYear = Math.floor((Date.now() - new Date(new Date().getFullYear(), 0, 0).getTime()) / 86400000);
  const directCta = (dayOfYear + (SLOT === "19:00" ? 1 : 0)) % 3 === 0;

  const prompt = `Kamu adalah scriptwriter drama mini Instagram Reels untuk akun @catatancompany (by Talent Up), meniru struktur viral akun storytelling 2D Indonesia.

SEGMEN TARGET: ${seg.label}
FOKUS SOLUSI / FITUR CAREERCOACH AI: ${seg.focus}
GAYA CTA CAPTION: ${directCta ? 'Ajak langsung komen "AI" di bawah untuk dapat link CareerCoach AI (Rp 149rb sekali beli) di DM.' : 'Soft-invite santai di akhir caption: kalau mau cek CareerCoach AI juga boleh komen "AI".'}

TUGAS: Buat 1 naskah drama mini kantor/karier 30-35 detik dengan 2 karakter lokal Indonesia:
- Boss/HR (suara pria tegas di awal, lalu hangat & respek di akhir)
- Kandidat/Karyawan (nama lokal, mis. Raka, Dina, Tari, Bima, Nisa, Bagas)

Kembalikan HANYA JSON valid:
{
  "kicker": "DRAMA KANTOR • ${seg.label.toUpperCase().slice(0, 18)}",
  "hookBanner": "2-4 kata kapital tajam (contoh: CV KOSONG?, DITOLAK REMOTE, VISA DITOLAK)",
  "candidateName": "nama depan lokal",
  "bossName": "Pak Hendra / Pak Bima / Bu Ratna",
  "docTitle": "judul singkat kertas CV lama (maks 16 char)",
  "docStamp": "kata merah di kertas lama (maks 10 char)",
  "portfolioTitle": "judul lembar solusi 1 halaman (maks 22 char)",
  "rows": [
    { "title": "Poin solusi 1 (maks 28 char)", "sub": "Dampak realistis tanpa angka palsu (maks 34 char)" },
    { "title": "Poin solusi 2 (maks 28 char)", "sub": "Dampak realistis (maks 34 char)" },
    { "title": "Poin solusi 3 (maks 28 char)", "sub": "Dampak realistis (maks 34 char)" }
  ],
  "approvalStamp": "LOLOS! / LANJUT!",
  "ttsLines": [
    { "speaker": "PakHendra", "text": "Kalimat tamparan pembuka singkat (6-10 kata). Gunakan ejaan si-vi, ha-er, menejer bila ada." },
    { "speaker": "Narator", "text": "1 kalimat pengenalan situasi di depan banyak orang." },
    { "speaker": "Narator", "text": "1 kalimat reaksi kandidat berhenti/terdiam." },
    { "speaker": "Narator", "text": "1 kalimat suasana canggung orang sekitar." },
    { "speaker": "Narator", "text": "1 kalimat momen tegang mau jawab tapi tertahan." },
    { "speaker": "Narator", "text": "1 kalimat twist menarik bukti solusi / 1 halaman rapi." },
    { "speaker": "Narator", "text": "1 kalimat penjelasan 3 poin bukti nyata." },
    { "speaker": "Narator", "text": "1 kalimat pendek: jelas dan rapi." },
    { "speaker": "Narator", "text": "1 kalimat boss diam lalu mengambil pulpen." },
    { "speaker": "PakHendra", "text": "1 kalimat payoff hangat & respek (8-12 kata)." }
  ],
  "captionLines": "Caption natural Bahasa Indonesia 3-4 paragraf pendek dipisah \\n\\n, TANPA em-dash, TANPA markdown bold/italic, TANPA klise AI. Akhiri ajakan komen AI untuk dapat link CareerCoach AI di DM."
}

ATURAN QUALITY GATE:
- DILARANG mengarang statistik persen atau testimoni palsu.
- DILARANG pakai em-dash (—) atau en-dash (–).
- Semua teks ramah layar HP, singkat, tajam, manusiawi.`.trim();

  let script = await callGeminiJson(prompt);
  // Quality Gate sederhana: jika kurang rows atau ttsLines, revisi 1x
  if (!Array.isArray(script?.ttsLines) || script.ttsLines.length < 8 || !Array.isArray(script?.rows) || script.rows.length < 3) {
    script = await callGeminiJson(prompt + "\n\nPERINGATAN: Pastikan ttsLines tepat 10 item dan rows tepat 3 item.");
  }

  script.hookBanner = sanitizeNoDash(script.hookBanner || "DRAMA KANTOR").toUpperCase();
  script.kicker = sanitizeNoDash(script.kicker || "DRAMA KANTOR").toUpperCase();
  script.captionLines = sanitizeNoDash(script.captionLines || 'Mau rapihin CV & persiapan interview pakai CareerCoach AI? Komen "AI" di bawah ya!');
  return script;
}

async function generateGeminiTts(script, outWav) {
  const transcript = script.ttsLines
    .map((l) => `${l.speaker === "PakHendra" ? "PakHendra" : "Narator"}: ${sanitizeNoDash(l.text)}`)
    .join("\n");

  const actingPrompt = `Bacakan drama kantor pendek berbahasa Indonesia berikut dengan SANGAT NATURAL seperti pendongeng manusia asli di Instagram Reels (BUKAN robot, BUKAN pembaca berita).

Arahan akting:
- Aksen Jakarta/urban yang luwes dan hangat.
- Singkatan diucapkan alami Indonesia: "si-vi", "ha-er", "menejer".
- PakHendra: pria dewasa berwibawa. Dingin & tegas di pembuka, lalu melunak hangat & respek di penutup.
- Narator: suara hangat, hidup, berjeda napas dramatis di bagian tegang.

Naskah:
${transcript}`;

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${TTS_MODEL}:generateContent?key=${encodeURIComponent(GEMINI_API_KEY)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: actingPrompt }] }],
        generationConfig: {
          responseModalities: ["AUDIO"],
          speechConfig: {
            multiSpeakerVoiceConfig: {
              speakerVoiceConfigs: [
                { speaker: "PakHendra", voiceConfig: { prebuiltVoiceConfig: { voiceName: "Charon" } } },
                { speaker: "Narator", voiceConfig: { prebuiltVoiceConfig: { voiceName: "Kore" } } },
              ],
            },
          },
        },
      }),
    }
  );
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(`Gemini TTS gagal: ${data?.error?.message || res.statusText}`);
  }
  const parts = data?.candidates?.[0]?.content?.parts || [];
  const audioPart = parts.find((p) => p?.inlineData?.data)?.inlineData;
  if (!audioPart) throw new Error("Respons Gemini TTS tidak berisi audio.");

  const pcmPath = outWav.replace(/\.wav$/, ".pcm");
  fs.writeFileSync(pcmPath, Buffer.from(audioPart.data, "base64"));
  const rateMatch = String(audioPart.mimeType || "").match(/rate=(\d+)/);
  const sr = rateMatch ? rateMatch[1] : "24000";

  execFileSync("ffmpeg", [
    "-y", "-hide_banner", "-loglevel", "error",
    "-f", "s16le", "-ar", sr, "-ac", "1", "-i", pcmPath,
    "-ar", "44100", "-ac", "1", outWav,
  ]);
  fs.rmSync(pcmPath, { force: true });

  const durStr = execFileSync("ffprobe", [
    "-v", "error", "-show_entries", "format=duration",
    "-of", "default=noprint_wrappers=1:nokey=1", outWav,
  ], { encoding: "utf8" }).trim();
  return Math.max(12, parseFloat(durStr) || 32);
}

function writeWavMono(filePath, samples, sr = 44100) {
  const buf = Buffer.alloc(44 + samples.length * 2);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + samples.length * 2, 4);
  buf.write("WAVE", 8);
  buf.write("fmt ", 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sr, 24);
  buf.writeUInt32LE(sr * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(samples.length * 2, 40);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-0.95, Math.min(0.95, samples[i]));
    buf.writeInt16LE(Math.round(s * 32767), 44 + i * 2);
  }
  fs.writeFileSync(filePath, buf);
}

function generateBgmAndSfx(workDir, duration) {
  const sr = 44100;
  // Playful editorial marimba BGM
  const n = Math.ceil((duration + 0.5) * sr);
  const bgm = new Float32Array(n);
  const chords = [
    [261.63, 329.63, 392.0, 523.25],
    [220.0, 261.63, 329.63, 440.0],
    [174.61, 220.0, 261.63, 349.23],
    [196.0, 246.94, 293.66, 392.0],
  ];
  const beat = 0.46;
  let step = 0;
  for (let t = 0; t < duration; t += beat) {
    const chord = chords[Math.floor(step / 4) % chords.length];
    const freq = chord[step % 4];
    const isBass = step % 4 === 0;
    const startI = Math.floor(t * sr);
    const len = Math.min(Math.floor((isBass ? 0.65 : 0.38) * sr), n - startI);
    for (let k = 0; k < len; k++) {
      const tt = k / sr;
      const env = Math.exp(-tt * (isBass ? 4.5 : 8.5));
      let v = Math.sin(2 * Math.PI * freq * tt) * 0.6;
      if (isBass) v += Math.sin(Math.PI * freq * tt) * 0.4;
      bgm[startI + k] += v * env * 0.16;
    }
    step++;
  }
  const bgmPath = path.join(workDir, "bgm.wav");
  writeWavMono(bgmPath, bgm, sr);

  // Pop click
  const pop = new Float32Array(Math.floor(0.12 * sr));
  for (let i = 0; i < pop.length; i++) {
    const t = i / sr;
    pop[i] = Math.sin(2 * Math.PI * (650 - t * 2400) * t) * Math.exp(-t * 32) * 0.5;
  }
  const popPath = path.join(workDir, "pop.wav");
  writeWavMono(popPath, pop, sr);

  // Chime ding
  const ding = new Float32Array(Math.floor(0.8 * sr));
  for (let i = 0; i < ding.length; i++) {
    const t = i / sr;
    ding[i] = (Math.sin(2 * Math.PI * 1046.5 * t) * 0.5 + Math.sin(2 * Math.PI * 1568 * t) * 0.35) * Math.exp(-t * 5) * 0.45;
  }
  const dingPath = path.join(workDir, "ding.wav");
  writeWavMono(dingPath, ding, sr);

  return { bgmPath, popPath, dingPath };
}

function buildWordsTimeline(script, duration) {
  const cleanDisplay = (w) =>
    w
      .replace(/si-vi/gi, "CV")
      .replace(/ha-er/gi, "HR")
      .replace(/menejer/gi, "manajer");
  const allWords = script.ttsLines
    .flatMap((l) => sanitizeNoDash(l.text).split(/\s+/))
    .map(cleanDisplay)
    .filter(Boolean);
  const totalChars = allWords.reduce((s, w) => s + Math.max(2, w.length), 0);
  let cur = 0.08;
  const usable = Math.max(8, duration - 0.35);
  return allWords.map((text) => {
    const span = (Math.max(2, text.length) / totalChars) * usable;
    const item = { text, start: Number(cur.toFixed(3)), end: Number((cur + span).toFixed(3)) };
    cur += span;
    return item;
  });
}

function buildHtml(script, words, duration, logoDataUrl) {
  const esc = (s) =>
    String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  const r1 = script.rows?.[0] || { title: "Bukti Proyek 1", sub: "Dampak terukur" };
  const r2 = script.rows?.[1] || { title: "Bukti Proyek 2", sub: "Hasil nyata & rapi" };
  const r3 = script.rows?.[2] || { title: "Bukti Proyek 3", sub: "Relevan target posisi" };

  return `<!DOCTYPE html><html lang="id"><head><meta charset="UTF-8" /><style>
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:1080px;height:1920px;overflow:hidden;background:#F4F1EA;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif;color:#141413}
#stage{width:1080px;height:1920px;position:relative;overflow:hidden;background:#F4F1EA}
#scene-world{position:absolute;inset:0;width:1080px;height:1920px;transform-origin:540px 880px}
.top-progress-bg{position:absolute;top:44px;left:64px;right:64px;height:10px;border-radius:999px;background:rgba(20,20,19,.16);z-index:50;overflow:hidden}
#top-progress-fill{height:100%;width:0;background:#B84A2E;border-radius:999px}
.brand-chip{position:absolute;top:76px;left:64px;z-index:50;background:rgba(255,255,255,.92);border:3px solid #141413;border-radius:999px;padding:10px 22px;display:flex;align-items:center}
.brand-chip img{height:30px;display:block}
#title-banner{position:absolute;top:230px;left:84px;right:84px;background:#fff;border:7px solid #141413;box-shadow:12px 12px 0 #141413;border-radius:26px;padding:28px 36px;text-align:center;z-index:45}
#title-banner .kicker{font-size:24px;font-weight:800;color:#9E3C23;letter-spacing:.08em;text-transform:uppercase;margin-bottom:6px}
#title-banner .title{font-size:70px;font-weight:900;letter-spacing:-.03em;line-height:1.05}
#caption-wrap{position:absolute;bottom:240px;left:64px;right:64px;display:flex;justify-content:center;z-index:60}
#caption-pill{background:#fff;border:6px solid #141413;box-shadow:0 10px 0 #141413;border-radius:24px;padding:22px 38px;font-size:46px;font-weight:900;line-height:1.25;text-align:center;max-width:940px;display:flex;flex-wrap:wrap;justify-content:center;gap:10px 14px}
#caption-pill .w{display:inline-block;padding:0 4px;border-radius:10px}
#caption-pill .w.active{color:#fff;background:#B84A2E;padding:0 12px}
#desk-scene{position:absolute;inset:0;background:#C79A6B;z-index:20;opacity:0}
#stamp-scene{position:absolute;inset:0;background:#F4F1EA;z-index:25;opacity:0}
</style></head><body><div id="stage">
<div class="top-progress-bg"><div id="top-progress-fill"></div></div>
<div class="brand-chip">${logoDataUrl ? `<img src="${logoDataUrl}" />` : `<b>Catatan Company</b>`}</div>
<div id="title-banner"><div class="kicker">${esc(script.kicker)}</div><div class="title">${esc(script.hookBanner)}</div></div>
<div id="scene-world"><svg width="1080" height="1920" viewBox="0 0 1080 1920">
<rect x="-200" y="-200" width="1480" height="1360" fill="#F4F1EA"/><rect x="-200" y="1140" width="1480" height="980" fill="#E3DAC8"/>
<line x1="-200" y1="1140" x2="1280" y2="1140" stroke="#141413" stroke-width="6"/>
<rect x="40" y="540" width="210" height="600" rx="14" fill="#DDD4C2" stroke="#141413" stroke-width="6"/>
<rect x="290" y="560" width="320" height="210" rx="14" fill="#D4A676" stroke="#141413" stroke-width="6"/>
<circle cx="715" cy="595" r="56" fill="#fff" stroke="#141413" stroke-width="6"/>
<line x1="715" y1="595" x2="715" y2="560" stroke="#141413" stroke-width="6" stroke-linecap="round"/>
<line x1="715" y1="595" x2="742" y2="606" stroke="#B84A2E" stroke-width="5" stroke-linecap="round"/>
<rect x="820" y="535" width="210" height="250" rx="14" fill="#DCE8EF" stroke="#141413" stroke-width="6"/>
<circle cx="980" cy="595" r="24" fill="#F2C94C"/>
<g id="app-1" transform="translate(80,790)"><rect x="18" y="130" width="90" height="190" rx="34" fill="#5D7B93" stroke="#141413" stroke-width="5"/><circle cx="63" cy="84" r="48" fill="#E8BE96" stroke="#141413" stroke-width="5"/><path d="M18 76 C22 28,104 28,108 76 C88 58,38 58,18 76 Z" fill="#1E1E1C"/><circle cx="48" cy="88" r="5" fill="#141413"/><circle cx="78" cy="88" r="5" fill="#141413"/></g>
<g id="app-2" transform="translate(175,805)"><rect x="18" y="130" width="90" height="190" rx="34" fill="#6F8A6D" stroke="#141413" stroke-width="5"/><circle cx="63" cy="84" r="48" fill="#F0CAA5" stroke="#141413" stroke-width="5"/><path d="M14 82 C16 20,110 20,112 82 C100 54,26 54,14 82 Z" fill="#2A2622"/><circle cx="48" cy="88" r="5" fill="#141413"/><circle cx="78" cy="88" r="5" fill="#141413"/></g>
<g id="app-3" transform="translate(270,815)"><rect x="18" y="130" width="90" height="190" rx="34" fill="#8C6D62" stroke="#141413" stroke-width="5"/><circle cx="63" cy="84" r="48" fill="#E6BC94" stroke="#141413" stroke-width="5"/><path d="M15 80 C20 26,106 26,111 80 C90 58,36 58,15 80 Z" fill="#141413"/><circle cx="48" cy="88" r="5" fill="#141413"/><circle cx="78" cy="88" r="5" fill="#141413"/></g>
<g transform="translate(690,745)">
<rect x="44" y="190" width="212" height="310" rx="58" fill="#232321" stroke="#141413" stroke-width="7"/>
<polygon points="150,192 124,250 176,250" fill="#fff" stroke="#141413" stroke-width="5"/>
<polygon points="150,210 138,236 150,320 162,236" fill="#B84A2E" stroke="#141413" stroke-width="4"/>
<g id="hendra-arm" transform="translate(46,245)"><rect x="-24" y="0" width="44" height="130" rx="22" fill="#232321" stroke="#141413" stroke-width="6"/><circle cx="-2" cy="136" r="24" fill="#E8BE96" stroke="#141413" stroke-width="5"/></g>
<circle cx="150" cy="112" r="88" fill="#E8BE96" stroke="#141413" stroke-width="7"/>
<path d="M62 98 C72 18,228 18,238 98 C215 68,85 68,62 98 Z" fill="#2C2C2A"/>
<rect x="92" y="96" width="48" height="36" rx="8" fill="#fff" stroke="#141413" stroke-width="6"/>
<rect x="160" y="96" width="48" height="36" rx="8" fill="#fff" stroke="#141413" stroke-width="6"/>
<line x1="140" y1="112" x2="160" y2="112" stroke="#141413" stroke-width="6"/>
<circle cx="116" cy="115" r="7" fill="#141413"/><circle cx="184" cy="115" r="7" fill="#141413"/>
<rect id="hendra-mouth" x="128" y="156" width="44" height="10" rx="5" fill="#141413"/>
</g>
<rect x="610" y="1080" width="440" height="320" rx="16" fill="#A07549" stroke="#141413" stroke-width="7"/>
<rect x="590" y="1055" width="480" height="44" rx="12" fill="#B68A5C" stroke="#141413" stroke-width="7"/>
<rect x="860" y="1010" width="150" height="46" rx="8" fill="#141413"/>
<text x="935" y="1041" text-anchor="middle" font-size="22" font-weight="800" fill="#F4F1EA">HRD</text>
<g transform="translate(360,765)">
<rect x="92" y="425" width="48" height="190" rx="16" fill="#2A2E35" stroke="#141413" stroke-width="6"/>
<rect x="158" y="425" width="48" height="190" rx="16" fill="#2A2E35" stroke="#141413" stroke-width="6"/>
<rect x="70" y="205" width="160" height="240" rx="48" fill="#3B5B7C" stroke="#141413" stroke-width="7"/>
<g id="raka-arm" transform="translate(222,250)"><rect x="0" y="-18" width="128" height="42" rx="21" fill="#3B5B7C" stroke="#141413" stroke-width="6"/><circle cx="132" cy="4" r="22" fill="#F3CFA9" stroke="#141413" stroke-width="5"/>
<g transform="translate(115,-120)"><rect width="142" height="190" rx="10" fill="#fff" stroke="#141413" stroke-width="6"/><rect width="142" height="36" rx="8" fill="#141413"/>
<text x="71" y="25" text-anchor="middle" font-size="16" font-weight="900" fill="#F4F1EA">${esc(script.docTitle || "CV LAMA")}</text>
<rect x="18" y="114" width="106" height="54" rx="8" fill="#FBEAE6" stroke="#B84A2E" stroke-width="3" stroke-dasharray="6 4"/>
<text x="71" y="148" text-anchor="middle" font-size="16" font-weight="800" fill="#9E3C23">${esc(script.docStamp || "SKIP")}</text></g></g>
<circle cx="150" cy="116" r="88" fill="#F3CFA9" stroke="#141413" stroke-width="7"/>
<path d="M64 102 C72 16,228 16,236 102 C210 68,92 68,64 102 Z" fill="#1B1B19"/>
<ellipse id="raka-eye-l" cx="118" cy="118" rx="11" ry="12" fill="#141413"/>
<ellipse id="raka-eye-r" cx="182" cy="118" rx="11" ry="12" fill="#141413"/>
<path id="raka-mouth" d="M130 158 Q150 162 170 158" fill="none" stroke="#141413" stroke-width="6" stroke-linecap="round"/>
<path id="raka-sweat" d="M224 78 C236 104,236 122,224 122 C212 122,212 104,224 78 Z" fill="#6BB6E8" stroke="#141413" stroke-width="4" opacity="0"/>
</g></svg></div>
<div id="desk-scene"><svg width="1080" height="1920" viewBox="0 0 1080 1920">
<rect width="1080" height="1920" fill="#C79A6B"/>
<circle cx="910" cy="310" r="82" fill="#fff" stroke="#141413" stroke-width="7"/>
<circle cx="910" cy="310" r="56" fill="#5A3921" stroke="#141413" stroke-width="5"/>
<g id="desk-portfolio" transform="translate(105,360)">
<rect width="870" height="1040" rx="28" fill="#fff" stroke="#141413" stroke-width="9"/>
<rect width="870" height="118" rx="24" fill="#141413"/>
<text x="56" y="72" font-size="38" font-weight="900" fill="#F4F1EA">${esc(script.portfolioTitle || "SOLUSI 1 HALAMAN")}</text>
<g id="proj-row-1" opacity="0" transform="translate(54,175)"><rect width="762" height="205" rx="22" fill="#F4F1EA" stroke="#141413" stroke-width="6"/><circle cx="72" cy="102" r="36" fill="#B84A2E" stroke="#141413" stroke-width="5"/><text x="72" y="116" text-anchor="middle" font-size="38" font-weight="900" fill="#fff">1</text><text x="136" y="88" font-size="34" font-weight="900" fill="#141413">${esc(r1.title)}</text><text x="136" y="142" font-size="28" font-weight="700" fill="#9E3C23">${esc(r1.sub)}</text></g>
<g id="proj-row-2" opacity="0" transform="translate(54,420)"><rect width="762" height="205" rx="22" fill="#F4F1EA" stroke="#141413" stroke-width="6"/><circle cx="72" cy="102" r="36" fill="#B84A2E" stroke="#141413" stroke-width="5"/><text x="72" y="116" text-anchor="middle" font-size="38" font-weight="900" fill="#fff">2</text><text x="136" y="88" font-size="34" font-weight="900" fill="#141413">${esc(r2.title)}</text><text x="136" y="142" font-size="28" font-weight="700" fill="#9E3C23">${esc(r2.sub)}</text></g>
<g id="proj-row-3" opacity="0" transform="translate(54,665)"><rect width="762" height="205" rx="22" fill="#E9F5EE" stroke="#141413" stroke-width="6"/><circle cx="72" cy="102" r="36" fill="#1B7A46" stroke="#141413" stroke-width="5"/><text x="72" y="116" text-anchor="middle" font-size="38" font-weight="900" fill="#fff">3</text><text x="136" y="88" font-size="34" font-weight="900" fill="#141413">${esc(r3.title)}</text><text x="136" y="142" font-size="28" font-weight="700" fill="#1B7A46">${esc(r3.sub)}</text></g>
</g></svg></div>
<div id="stamp-scene"><svg width="1080" height="1920" viewBox="0 0 1080 1920">
<rect width="1080" height="1920" fill="#F4F1EA"/>
<g transform="translate(115,380)"><rect width="850" height="980" rx="34" fill="#fff" stroke="#141413" stroke-width="9"/>
<rect width="850" height="122" rx="30" fill="#141413"/><text x="425" y="76" text-anchor="middle" font-size="44" font-weight="900" fill="#F4F1EA">KEPUTUSAN INTERVIEW</text>
<text x="72" y="218" font-size="36" font-weight="800" fill="#141413">Kandidat: ${esc(script.candidateName || "Raka")}</text>
<text x="72" y="280" font-size="30" font-weight="600" fill="#6B6A66">Komen "AI" buat cek CareerCoach AI</text>
<rect x="72" y="340" width="706" height="84" rx="18" fill="#E9F5EE" stroke="#141413" stroke-width="5"/><text x="116" y="395" font-size="34" font-weight="800" fill="#1B7A46">✓  Bukti kerja terukur</text>
<rect x="72" y="446" width="706" height="84" rx="18" fill="#E9F5EE" stroke="#141413" stroke-width="5"/><text x="116" y="501" font-size="34" font-weight="800" fill="#1B7A46">✓  Relevan posisi target</text>
<rect x="72" y="590" width="706" height="240" rx="22" fill="#F4F1EA" stroke="#141413" stroke-width="6" stroke-dasharray="14 10"/>
<path id="sig-path" d="M128 765 C175 680,215 805,275 725 C325 660,360 795,435 720 C485 685,535 775,620 715 C660 695,695 755,725 720" fill="none" stroke="#141413" stroke-width="14" stroke-linecap="round" stroke-dasharray="900" stroke-dashoffset="900"/>
<g id="lolos-stamp" opacity="0" transform="translate(225,848) rotate(-8)"><rect width="410" height="106" rx="20" fill="#B84A2E" stroke="#141413" stroke-width="8"/><text x="205" y="70" text-anchor="middle" font-size="50" font-weight="900" fill="#fff">${esc(script.approvalStamp || "LOLOS!")}</text></g>
</g></svg></div>
<div id="caption-wrap"><div id="caption-pill"></div></div>
</div><script>
const WORDS=${JSON.stringify(words)};
const D=${duration.toFixed(3)};
const CHUNKS=[];let cur=[];
for(let i=0;i<WORDS.length;i++){cur.push(WORDS[i]);if(cur.length>=4||i===WORDS.length-1){CHUNKS.push({start:cur[0].start,end:cur[cur.length-1].end+0.25,words:cur});cur=[];}}
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const eo=t=>1-Math.pow(1-clamp(t,0,1),3);
const eio=t=>{t=clamp(t,0,1);return t<.5?4*t*t*t:1-Math.pow(-2*t+2,3)/2};
const $=id=>document.getElementById(id);
window.__setTime=function(t){
  const p=t/D;
  $("top-progress-fill").style.width=(clamp(p,0,1)*100)+"%";
  $("title-banner").style.opacity=p<0.12?String(clamp(eo(t/.3)-(p>0.095?eio((p-0.095)/0.025):0),0,1)):"0";
  let s=1,cx=0,cy=0;
  if(p<0.12){const k=eio(p/0.12);s=1+0.12*k;cx=-40*k}
  else if(p<0.24){const k=eio((p-0.12)/0.12);s=1.12+0.1*k;cx=-160*k}
  else if(p<0.38){const k=eio((p-0.24)/0.14);s=1.22+0.1*k;cx=70*k}
  else if(p<0.5){s=1.95;cx=110+(p>0.44?Math.sin(t*56)*6:0);cy=120}
  $("scene-world").style.transform="translate("+cx+"px,"+cy+"px) scale("+s+")";
  const mh=(p<0.11||p>0.86)?10+Math.abs(Math.sin(t*16))*20:10;
  $("hendra-mouth").setAttribute("height",String(mh));
  $("hendra-arm").setAttribute("transform","translate(46,245) rotate("+(p<0.12?Math.sin(t*8)*14-14:0)+")");
  const blk=(t%3.2)>3.04?0.15:1;
  $("raka-eye-l").setAttribute("ry",String(12*blk));
  $("raka-eye-r").setAttribute("ry",String(12*blk));
  $("raka-arm").setAttribute("transform","translate(222,250) rotate("+(p>0.26&&p<0.5?-14+Math.sin(t*18)*1.5:0)+")");
  $("raka-sweat").setAttribute("opacity",p>0.38&&p<0.5?"1":"0");
  $("raka-sweat").setAttribute("transform","translate(0,"+clamp((p-0.38)/0.1,0,1)*36+")");
  const dk=p>0.3&&p<0.5?eo((p-0.3)/0.04)*34:0;
  $("app-1").setAttribute("transform","translate(80,"+(790+dk)+")");
  $("app-2").setAttribute("transform","translate(175,"+(805+dk)+")");
  $("app-3").setAttribute("transform","translate(270,"+(815+dk)+")");
  if(p>=0.5&&p<0.8){
    $("desk-scene").style.opacity=String(clamp(eo((p-0.5)/0.02)-(p>0.77?eio((p-0.77)/0.03):0),0,1));
    $("desk-portfolio").setAttribute("transform","translate(105,"+(360+(1-eo((p-0.51)/0.05))*820)+")");
    $("proj-row-1").setAttribute("opacity",String(eo((p-0.58)/0.03)));
    $("proj-row-2").setAttribute("opacity",String(eo((p-0.64)/0.03)));
    $("proj-row-3").setAttribute("opacity",String(eo((p-0.70)/0.03)));
  } else $("desk-scene").style.opacity="0";
  if(p>=0.8){
    $("stamp-scene").style.opacity=String(eo((p-0.8)/0.02));
    $("sig-path").setAttribute("stroke-dashoffset",String(900*(1-eio((p-0.83)/0.08))));
    if(p>=0.93){const sp=eo((p-0.93)/0.02);$("lolos-stamp").setAttribute("opacity",String(sp));$("lolos-stamp").setAttribute("transform","translate(225,848) rotate(-8) scale("+(1.6-0.6*sp)+")")}
    else $("lolos-stamp").setAttribute("opacity","0");
  } else $("stamp-scene").style.opacity="0";
  const c=CHUNKS.find(x=>t>=x.start-0.05&&t<=x.end);
  if(!c)$("caption-pill").style.opacity="0";
  else{$("caption-pill").style.opacity="1";$("caption-pill").innerHTML=c.words.map(w=>'<span class="w '+(t>=w.start-0.03&&t<=w.end+0.06?'active':'')+'">'+w.text+'</span>').join("")}
};
window.__setTime(0);
</script></body></html>`;
}

function findBrowser() {
  const candidates = [
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  ];
  for (const c of candidates) if (fs.existsSync(c)) return c;
  throw new Error("Chrome/Chromium tidak ditemukan.");
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, "127.0.0.1", () => {
      const a = srv.address();
      srv.close(() => resolve(a.port));
    });
    srv.on("error", reject);
  });
}

async function waitForJson(url, timeoutMs = 15000) {
  const s = Date.now();
  while (Date.now() - s < timeoutMs) {
    try {
      const r = await fetch(url);
      if (r.ok) return r.json();
    } catch {}
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error("Timeout waiting for CDP");
}

function cdpClient(wsUrl) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    let id = 1;
    const pending = new Map();
    ws.addEventListener("open", () =>
      resolve({
        send(method, params = {}) {
          const cid = id++;
          return new Promise((res, rej) => {
            pending.set(cid, { res, rej });
            ws.send(JSON.stringify({ id: cid, method, params }));
          });
        },
        close() {
          try { ws.close(); } catch {}
        },
      })
    );
    ws.addEventListener("message", (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && pending.has(msg.id)) {
        const { res, rej } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) rej(new Error(msg.error.message));
        else res(msg.result);
      }
    });
    ws.addEventListener("error", reject);
  });
}

async function renderFrames(htmlPath, framesDir, duration, fps = 30) {
  fs.mkdirSync(framesDir, { recursive: true });
  const browser = findBrowser();
  const port = await getFreePort();
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), "cc-reels-"));
  const proc = spawn(browser, [
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${userData}`,
    "--headless=new",
    "--disable-gpu",
    "--no-sandbox",
    "--disable-dev-shm-usage",
    "--hide-scrollbars",
    "--window-size=1080,1920",
    "about:blank",
  ], { stdio: "ignore" });

  try {
    const targets = await waitForJson(`http://127.0.0.1:${port}/json/list`);
    const page = targets.find((t) => t.type === "page") ?? targets[0];
    const cdp = await cdpClient(page.webSocketDebuggerUrl);
    await cdp.send("Page.enable");
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1080, height: 1920, deviceScaleFactor: 1, mobile: false });
    await cdp.send("Page.navigate", { url: pathToFileURL(htmlPath).href });
    await new Promise((r) => setTimeout(r, 600));

    const total = Math.round(duration * fps);
    for (let i = 0; i < total; i++) {
      await cdp.send("Runtime.evaluate", { expression: `window.__setTime(${(i / fps).toFixed(4)})` });
      const shot = await cdp.send("Page.captureScreenshot", { format: "jpeg", quality: 86 });
      fs.writeFileSync(path.join(framesDir, `f_${String(i).padStart(5, "0")}.jpg`), Buffer.from(shot.data, "base64"));
      if (i % 200 === 0) console.log(`Frame ${i}/${total}`);
    }
    cdp.close();
  } finally {
    try { proc.kill("SIGKILL"); } catch {}
    try { fs.rmSync(userData, { recursive: true, force: true }); } catch {}
  }
}

async function main() {
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "cc-reels-job-"));
  try {
    const slotIdx = Math.floor(Date.now() / (12 * 3600 * 1000)) % SEGMENTS.length;
    const seg = SEGMENTS[slotIdx];
    console.log(`Segment: ${seg.key} (${seg.label})`);

    const script = await generateScript(seg);
    console.log(`Hook: ${script.hookBanner}`);

    const voWav = path.join(workDir, "vo.wav");
    const duration = await generateGeminiTts(script, voWav);
    console.log(`Gemini TTS duration: ${duration.toFixed(2)}s`);

    const { bgmPath, popPath, dingPath } = generateBgmAndSfx(workDir, duration);
    const words = buildWordsTimeline(script, duration);

    const logoPath = path.join(process.cwd(), "public", "catatancompany", "logo-inline.png");
    const logoDataUrl = fs.existsSync(logoPath)
      ? `data:image/png;base64,${fs.readFileSync(logoPath).toString("base64")}`
      : "";

    const htmlPath = path.join(workDir, "scene.html");
    fs.writeFileSync(htmlPath, buildHtml(script, words, duration, logoDataUrl), "utf8");

    const framesDir = path.join(workDir, "frames");
    await renderFrames(htmlPath, framesDir, duration, 30);

    const outMp4 = path.join(workDir, "out.mp4");
    const p1 = Math.round(duration * 0.58 * 1000);
    const p2 = Math.round(duration * 0.64 * 1000);
    const p3 = Math.round(duration * 0.70 * 1000);
    const dingMs = Math.round(duration * 0.93 * 1000);

    execFileSync("ffmpeg", [
      "-y", "-hide_banner", "-loglevel", "error",
      "-framerate", "30", "-i", path.join(framesDir, "f_%05d.jpg"),
      "-i", voWav, "-i", bgmPath, "-i", popPath, "-i", dingPath,
      "-filter_complex",
      `[1:a]volume=1.18[vo];[2:a]volume=0.25,atrim=0:${duration.toFixed(2)}[bgm];` +
      `[3:a]volume=0.35,adelay=${p1}|${p1}[s1];[3:a]volume=0.35,adelay=${p2}|${p2}[s2];[3:a]volume=0.35,adelay=${p3}|${p3}[s3];` +
      `[4:a]volume=0.45,adelay=${dingMs}|${dingMs}[sd];` +
      `[vo][bgm][s1][s2][s3][sd]amix=inputs=6:normalize=0:duration=first[aout]`,
      "-map", "0:v", "-map", "[aout]", "-t", duration.toFixed(2),
      "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "23",
      "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", outMp4,
    ]);

    const sizeMb = (fs.statSync(outMp4).size / 1024 / 1024).toFixed(2);
    console.log(`Rendered MP4: ${sizeMb} MB`);
    if (DRY_RUN) {
      console.log("DRY_RUN=1, skip upload & publish.");
      return;
    }

    // 1. Minta signed upload URL dari Vercel
    const upRes = await fetch(`${APP_URL}/api/cron/catatancompany-reels-upload-url`, {
      method: "POST",
      headers: { Authorization: `Bearer ${CRON_SECRET}`, "Content-Type": "application/json" },
      body: JSON.stringify({ fileName: `cc-reels-${Date.now()}.mp4` }),
    });
    const upData = await upRes.json();
    if (!upRes.ok || !upData.uploadUrl) throw new Error(`Gagal signed URL: ${JSON.stringify(upData)}`);

    // 2. Upload MP4 ke Supabase Storage
    const putRes = await fetch(upData.uploadUrl, {
      method: "PUT",
      headers: { "Content-Type": "video/mp4" },
      body: fs.readFileSync(outMp4),
    });
    if (!putRes.ok) throw new Error(`Upload MP4 gagal: HTTP ${putRes.status}`);

    // 3. Publish IG Reels via Vercel (auto-cleanup MP4 + Telegram report)
    const pubRes = await fetch(`${APP_URL}/api/cron/catatancompany-reels-publish`, {
      method: "POST",
      headers: { Authorization: `Bearer ${CRON_SECRET}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        videoUrl: upData.publicUrl,
        r2Key: upData.r2Key,
        caption: `${script.captionLines}\n\n#catatancompany #tipskarir #carikerja #remotejob #talentup`,
        hookTitle: script.hookBanner,
        segment: seg.key,
        slot: SLOT,
      }),
    });
    const pubData = await pubRes.json();
    if (!pubRes.ok) throw new Error(`Publish Reels gagal: ${JSON.stringify(pubData)}`);
    console.log("PUBLISHED:", JSON.stringify(pubData));
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
