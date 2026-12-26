#!/usr/bin/env node
/**
 * Autonomous Multi-Scene IG Reels Studio Worker for @catatancompany (100% Free Cloud)
 * Features:
 * 1. Live Career Trend Research (Google News RSS Indonesia — zero API key)
 * 2. Rotates 6 CareerCoach AI target segments (incl. Remote Job & Overseas/Visa)
 * 3. AI Storyboarder chooses BOTH content AND visual editing scenario dynamically:
 *    - sceneTheme: "office_hrd" | "chat_scam" | "remote_visa" | "before_after"
 *    - mood: "light" | "dark" | "brick" (official Newsprint & Brick DNA)
 * 4. Automatic Quality Gate (zero em-dash, no fake stats, proper structure)
 * 5. Gemini TTS Multi-Speaker (Charon + Kore + acting direction + local ID pronunciation)
 * 6. Synthesizes mood-matched BGM + SFX WAVs -> Renders 1080x1920 30fps via Chrome CDP + FFmpeg
 * 7. Uploads via Vercel signed URL -> Publishes IG Reels @catatancompany -> Auto-cleanup MP4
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

if (!GEMINI_API_KEY) throw new Error("GEMINI_API_KEY belum diset di GitHub Secrets.");
if (!DRY_RUN && (!APP_URL || !CRON_SECRET)) throw new Error("APP_URL atau CRON_SECRET belum diset.");

const SEGMENTS = [
  { key: "fresh_grad", label: "Fresh Graduate / CV Kosong", focus: "Bukti 3 proyek nyata 1 halaman & CV ATS", preferredThemes: ["office_hrd", "before_after"] },
  { key: "jobseeker_stuck", label: "Jobseeker Mentok / Apply Sepi", focus: "CV berat, email kosong, & job fit score", preferredThemes: ["office_hrd", "before_after"] },
  { key: "career_switcher", label: "Career Switcher / Pindah Jalur", focus: "Portofolio mini & narasi transisi skill relevan", preferredThemes: ["before_after", "office_hrd"] },
  { key: "remote_job", label: "Remote Job Global", focus: "CV standar global & lolos screening kerja remote", preferredThemes: ["remote_visa", "before_after"] },
  { key: "overseas_visa", label: "Kerja Luar Negeri & Sponsor Visa", focus: "Kesiapan pindah ke luar negeri & peluang visa sponsorship", preferredThemes: ["remote_visa", "before_after"] },
  { key: "job_scam_interview", label: "Job Scam & Interview User", focus: "Deteksi loker bodong & simulasi interview pakai suara", preferredThemes: ["chat_scam", "office_hrd"] },
];

const TEXT_MODELS = ["gemini-3.5-flash-lite", "gemini-flash-latest", "gemini-3.1-flash-lite"];
const TTS_MODEL = "gemini-2.5-flash-preview-tts";

function sanitizeNoDash(s) {
  return String(s || "").replace(/\u2014|\u2013/g, ",").replace(/\*\*([^*]+)\*\*/g, "$1").trim();
}

async function fetchCareerTrends() {
  try {
    const q = encodeURIComponent("karir OR lowongan kerja OR remote work OR PHK Indonesia");
    const res = await fetch(`https://news.google.com/rss/search?q=${q}&hl=id&gl=ID&ceid=ID:id`, {
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return [];
    const xml = await res.text();
    const titles = [];
    for (const m of xml.matchAll(/<item>[\s\S]*?<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/gi)) {
      const t = m[1].replace(/<[^>]+>/g, "").replace(/\s+-\s+[^-]+$/, "").trim();
      if (t && titles.length < 4) titles.push(t);
    }
    return titles;
  } catch {
    return [];
  }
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
          generationConfig: { temperature: 0.92, responseMimeType: "application/json" },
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

async function generateStoryboardScript(seg, trends) {
  const dayOfYear = Math.floor((Date.now() - new Date(new Date().getFullYear(), 0, 0).getTime()) / 86400000);
  const directCta = (dayOfYear + (SLOT === "19:00" ? 1 : 0)) % 3 === 0;
  const themeChoice = seg.preferredThemes[dayOfYear % seg.preferredThemes.length];
  const moodChoice = themeChoice === "chat_scam" ? "dark" : dayOfYear % 3 === 0 ? "brick" : dayOfYear % 3 === 1 ? "dark" : "light";

  const trendBlock = trends.length > 0
    ? `TREN BERITA KARIER INDONESIA HARI INI (pakai sebagai inspirasi ringan jika relevan):\n${trends.map((t, i) => `${i + 1}. ${t}`).join("\n")}`
    : "Gunakan situasi nyata dunia kerja Indonesia yang relatable.";

  const prompt = `Kamu adalah creative director & scriptwriter Instagram Reels @catatancompany (by Talent Up).

SEGMEN TARGET: ${seg.label}
FOKUS SOLUSI / CAREERCOACH AI: ${seg.focus}
TEMPLATE VISUAL & EDITING TERPILIH: ${themeChoice}
MOOD WARNA: ${moodChoice}
${trendBlock}
GAYA CTA CAPTION: ${directCta ? 'Ajak langsung komen "AI" di bawah untuk dapat link CareerCoach AI (Rp 149rb sekali beli) di DM.' : 'Soft-invite santai di akhir caption: kalau mau cek CareerCoach AI juga boleh komen "AI".'}

ATURAN FORMAT VISUAL:
- Jika "chat_scam": isi 3 pesan chat mencurigakan/red-flag rekruter di "chatMessages" + "stampLabel": "SCAM!" atau "RED FLAG!".
- Jika "remote_visa": isi 3 langkah/syarat global/visa di "rows" + "destination": "TOKYO / BERLIN / REMOTE USD" + "stampLabel": "APPROVED!".
- Jika "before_after": isi kontras tajam "beforeTitle"/"beforeBullets" (2 baris) vs "afterTitle"/"afterBullets" (2 baris) + "stampLabel": "TEMBUS!".
- Jika "office_hrd": isi drama interview HRD + "docTitle"/"docStamp" + 3 "rows" solusi + "stampLabel": "LOLOS!".

Kembalikan HANYA JSON valid:
{
  "sceneTheme": "${themeChoice}",
  "mood": "${moodChoice}",
  "kicker": "label seri 2-3 kata (contoh: RED FLAG HR, REMOTE GLOBAL, DRAMA KANTOR)",
  "hookBanner": "2-4 kata kapital tajam",
  "candidateName": "nama lokal Indonesia (Raka/Dina/Tari/Bima/Nisa/Bagas)",
  "bossName": "Pak Hendra / Pak Bima / Bu Ratna",
  "docTitle": "CV LAMA (maks 14 char)",
  "docStamp": "KOSONG / SKIP (maks 10 char)",
  "destination": "REMOTE USD / BERLIN / SINGAPORE",
  "beforeTitle": "DULU (maks 20 char)",
  "beforeBullets": ["masalah singkat 1", "masalah singkat 2"],
  "afterTitle": "SEKARANG (maks 20 char)",
  "afterBullets": ["solusi singkat 1", "solusi singkat 2"],
  "chatMessages": [
    { "from": "them", "text": "pesan rekruter 1 singkat" },
    { "from": "me", "text": "balasan kandidat singkat" },
    { "from": "them", "text": "pesan jebakan/red flag" }
  ],
  "portfolioTitle": "judul kartu solusi (maks 22 char)",
  "rows": [
    { "title": "Poin 1 (maks 26 char)", "sub": "dampak realistis tanpa angka palsu (maks 34 char)" },
    { "title": "Poin 2 (maks 26 char)", "sub": "dampak realistis (maks 34 char)" },
    { "title": "Poin 3 (maks 26 char)", "sub": "dampak realistis (maks 34 char)" }
  ],
  "stampLabel": "LOLOS! / SCAM! / APPROVED! / TEMBUS!",
  "ttsLines": [
    { "speaker": "PakHendra", "text": "Kalimat hook pembuka tegas/tajam (6-10 kata). Ejaan si-vi, ha-er, menejer bila ada." },
    { "speaker": "Narator", "text": "1 kalimat pengenalan situasi." },
    { "speaker": "Narator", "text": "1 kalimat eskalasi / rasa canggung." },
    { "speaker": "Narator", "text": "1 kalimat detail red flag / konflik." },
    { "speaker": "Narator", "text": "1 kalimat momen tegang." },
    { "speaker": "Narator", "text": "1 kalimat twist / cara membalik keadaan." },
    { "speaker": "Narator", "text": "1 kalimat 3 bukti / langkah solusi nyata." },
    { "speaker": "Narator", "text": "1 kalimat pendek: jelas dan rapi." },
    { "speaker": "Narator", "text": "1 kalimat penutup menjelang keputusan." },
    { "speaker": "PakHendra", "text": "1 kalimat payoff hangat & berkesan (7-12 kata)." }
  ],
  "captionLines": "Caption Bahasa Indonesia 3-4 paragraf pendek dipisah \\n\\n, TANPA em-dash, TANPA markdown bold/italic, TANPA klise AI. Akhiri ajakan komen AI untuk dapat link CareerCoach AI di DM."
}

QUALITY GATE WAJIB:
- DILARANG mengarang statistik persen atau testimoni palsu.
- DILARANG pakai em-dash (—) atau en-dash (–).`.trim();

  let script = await callGeminiJson(prompt);
  if (!Array.isArray(script?.ttsLines) || script.ttsLines.length < 8 || !Array.isArray(script?.rows) || script.rows.length < 3) {
    script = await callGeminiJson(prompt + "\n\nPERINGATAN: ttsLines wajib 10 item dan rows wajib 3 item.");
  }
  script.sceneTheme = ["office_hrd", "chat_scam", "remote_visa", "before_after"].includes(script.sceneTheme) ? script.sceneTheme : themeChoice;
  script.mood = ["light", "dark", "brick"].includes(script.mood) ? script.mood : moodChoice;
  script.hookBanner = sanitizeNoDash(script.hookBanner || "DRAMA KANTOR").toUpperCase();
  script.kicker = sanitizeNoDash(script.kicker || "CATATAN COMPANY").toUpperCase();
  script.captionLines = sanitizeNoDash(script.captionLines || 'Mau cek CareerCoach AI? Komen "AI" di bawah ya!');
  return script;
}

async function generateGeminiTts(script, outWav) {
  const transcript = script.ttsLines
    .map((l) => `${l.speaker === "PakHendra" ? "PakHendra" : "Narator"}: ${sanitizeNoDash(l.text)}`)
    .join("\n");

  const actingPrompt = `Bacakan skenario drama pendek karier berbahasa Indonesia berikut dengan SANGAT NATURAL seperti pendongeng manusia asli di Instagram Reels (BUKAN robot, BUKAN pembaca berita).

Arahan akting:
- Aksen Jakarta/urban luwes & hangat.
- Singkatan alami Indonesia: "si-vi", "ha-er", "menejer".
- PakHendra: pria dewasa berwibawa. Tegas/tajam di pembuka, melunak hangat/berkesan di penutup.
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
  if (!res.ok) throw new Error(`Gemini TTS gagal: ${data?.error?.message || res.statusText}`);
  const audioPart = (data?.candidates?.[0]?.content?.parts || []).find((p) => p?.inlineData?.data)?.inlineData;
  if (!audioPart) throw new Error("Respons Gemini TTS tidak berisi audio.");

  const pcmPath = outWav.replace(/\.wav$/, ".pcm");
  fs.writeFileSync(pcmPath, Buffer.from(audioPart.data, "base64"));
  const sr = (String(audioPart.mimeType || "").match(/rate=(\d+)/) || [])[1] || "24000";
  execFileSync("ffmpeg", ["-y", "-hide_banner", "-loglevel", "error", "-f", "s16le", "-ar", sr, "-ac", "1", "-i", pcmPath, "-ar", "44100", "-ac", "1", outWav]);
  fs.rmSync(pcmPath, { force: true });

  const durStr = execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", outWav], { encoding: "utf8" }).trim();
  return Math.max(12, parseFloat(durStr) || 32);
}

function writeWavMono(filePath, samples, sr = 44100) {
  const buf = Buffer.alloc(44 + samples.length * 2);
  buf.write("RIFF", 0); buf.writeUInt32LE(36 + samples.length * 2, 4); buf.write("WAVE", 8);
  buf.write("fmt ", 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sr, 24); buf.writeUInt32LE(sr * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34);
  buf.write("data", 36); buf.writeUInt32LE(samples.length * 2, 40);
  for (let i = 0; i < samples.length; i++) buf.writeInt16LE(Math.round(Math.max(-0.95, Math.min(0.95, samples[i])) * 32767), 44 + i * 2);
  fs.writeFileSync(filePath, buf);
}

function generateBgmAndSfx(workDir, duration, mood) {
  const sr = 44100;
  const n = Math.ceil((duration + 0.5) * sr);
  const bgm = new Float32Array(n);
  // Mood-matched chord progressions!
  const chords = mood === "dark"
    ? [[220, 261.63, 329.63, 392], [174.61, 220, 261.63, 329.63], [196, 233.08, 293.66, 349.23], [164.81, 196, 246.94, 329.63]]
    : [[261.63, 329.63, 392, 523.25], [220, 261.63, 329.63, 440], [174.61, 220, 261.63, 349.23], [196, 246.94, 293.66, 392]];
  const beat = mood === "dark" ? 0.52 : 0.44;
  let step = 0;
  for (let t = 0; t < duration; t += beat) {
    const chord = chords[Math.floor(step / 4) % chords.length];
    const freq = chord[step % 4];
    const isBass = step % 4 === 0;
    const startI = Math.floor(t * sr);
    const len = Math.min(Math.floor((isBass ? 0.65 : 0.36) * sr), n - startI);
    for (let k = 0; k < len; k++) {
      const tt = k / sr;
      bgm[startI + k] += (Math.sin(2 * Math.PI * freq * tt) * 0.6 + (isBass ? Math.sin(Math.PI * freq * tt) * 0.4 : 0)) * Math.exp(-tt * (isBass ? 4.5 : 8.5)) * 0.16;
    }
    step++;
  }
  const bgmPath = path.join(workDir, "bgm.wav"); writeWavMono(bgmPath, bgm, sr);
  const pop = new Float32Array(Math.floor(0.12 * sr));
  for (let i = 0; i < pop.length; i++) { const t = i / sr; pop[i] = Math.sin(2 * Math.PI * (680 - t * 2400) * t) * Math.exp(-t * 30) * 0.5; }
  const popPath = path.join(workDir, "pop.wav"); writeWavMono(popPath, pop, sr);
  const ding = new Float32Array(Math.floor(0.8 * sr));
  for (let i = 0; i < ding.length; i++) { const t = i / sr; ding[i] = (Math.sin(2 * Math.PI * 1046.5 * t) * 0.5 + Math.sin(2 * Math.PI * 1568 * t) * 0.35) * Math.exp(-t * 5) * 0.45; }
  const dingPath = path.join(workDir, "ding.wav"); writeWavMono(dingPath, ding, sr);
  return { bgmPath, popPath, dingPath };
}

function buildWordsTimeline(script, duration) {
  const clean = (w) => w.replace(/si-vi/gi, "CV").replace(/ha-er/gi, "HR").replace(/menejer/gi, "manajer");
  const allWords = script.ttsLines.flatMap((l) => sanitizeNoDash(l.text).split(/\s+/)).map(clean).filter(Boolean);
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
  const esc = (s) => String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const palette = script.mood === "dark"
    ? { bg: "#141413", surface: "#222220", ink: "#F4F1EA", muted: "#A8A69E", accent: "#D96B4B", border: "#F4F1EA", pillBg: "#222220" }
    : script.mood === "brick"
    ? { bg: "#B84A2E", surface: "#FFFFFF", ink: "#141413", muted: "#5F5D58", accent: "#9E3C23", border: "#141413", pillBg: "#FFFFFF" }
    : { bg: "#F4F1EA", surface: "#FFFFFF", ink: "#141413", muted: "#6B6A66", accent: "#B84A2E", border: "#141413", pillBg: "#FFFFFF" };

  const rows = script.rows || [];
  const r1 = rows[0] || { title: "Langkah 1", sub: "Fokus dampak nyata" };
  const r2 = rows[1] || { title: "Langkah 2", sub: "Format rapi terbaca" };
  const r3 = rows[2] || { title: "Langkah 3", sub: "Siap tembus target" };
  const chats = script.chatMessages || [
    { from: "them", text: "Selamat, kamu lolos interview!" },
    { from: "me", text: "Wah makasih kak, tahap berikutnya apa?" },
    { from: "them", text: "Transfer biaya tes Rp 500rb dulu ya" },
  ];
  const bBullets = script.beforeBullets || ["Apply puluhan kali sepi", "CV nggak relevan target"];
  const aBullets = script.afterBullets || ["CV rapi standar global", "Bukti kerja langsung kebaca"];

  return `<!DOCTYPE html><html lang="id"><head><meta charset="UTF-8" /><style>
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:1080px;height:1920px;overflow:hidden;background:${palette.bg};font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif;color:${palette.ink}}
#stage{width:1080px;height:1920px;position:relative;overflow:hidden;background:${palette.bg}}
.top-progress-bg{position:absolute;top:44px;left:64px;right:64px;height:10px;border-radius:999px;background:rgba(255,255,255,.22);z-index:50;overflow:hidden}
#top-progress-fill{height:100%;width:0;background:${script.mood === "brick" ? "#141413" : palette.accent};border-radius:999px}
.brand-chip{position:absolute;top:76px;left:64px;z-index:50;background:#fff;border:3px solid #141413;border-radius:999px;padding:10px 22px;display:flex;align-items:center}
.brand-chip img{height:30px;display:block}
#title-banner{position:absolute;top:210px;left:76px;right:76px;background:${palette.surface};color:${palette.ink};border:7px solid ${palette.border};box-shadow:12px 12px 0 ${script.mood === "dark" ? palette.accent : "#141413"};border-radius:26px;padding:28px 36px;text-align:center;z-index:45}
#title-banner .kicker{font-size:24px;font-weight:800;color:${palette.accent};letter-spacing:.08em;text-transform:uppercase;margin-bottom:6px}
#title-banner .title{font-size:66px;font-weight:900;letter-spacing:-.03em;line-height:1.06}
#main-card{position:absolute;top:470px;left:76px;right:76px;height:960px;background:${palette.surface};color:${palette.ink};border:7px solid ${palette.border};border-radius:36px;box-shadow:14px 14px 0 rgba(0,0,0,.18);padding:52px;overflow:hidden;display:flex;flex-direction:column;justify-content:center;gap:28px}
#caption-wrap{position:absolute;bottom:235px;left:64px;right:64px;display:flex;justify-content:center;z-index:60}
#caption-pill{background:#fff;color:#141413;border:6px solid #141413;box-shadow:0 10px 0 #141413;border-radius:24px;padding:22px 38px;font-size:44px;font-weight:900;line-height:1.25;text-align:center;max-width:940px;display:flex;flex-wrap:wrap;justify-content:center;gap:10px 14px}
#caption-pill .w{display:inline-block;padding:0 4px;border-radius:10px}
#caption-pill .w.active{color:#fff;background:#B84A2E;padding:0 12px}
.row-card{background:${script.mood === "dark" ? "#2E2E2B" : "#F4F1EA"};border:5px solid ${palette.border};border-radius:24px;padding:28px 32px;display:flex;align-items:center;gap:24px;opacity:0}
.num{width:64px;height:64px;border-radius:50%;background:${palette.accent};color:#fff;border:4px solid ${palette.border};display:flex;align-items:center;justify-content:center;font-size:32px;font-weight:900;flex-shrink:0}
.bubble{padding:26px 32px;border-radius:26px;font-size:34px;font-weight:700;line-height:1.35;max-width:86%;border:5px solid ${palette.border};opacity:0}
.b-them{background:${script.mood === "dark" ? "#2E2E2B" : "#F4F1EA"};align-self:flex-start;border-bottom-left-radius:8px}
.b-me{background:#1B7A46;color:#fff;align-self:flex-end;border-bottom-right-radius:8px}
.b-alert{background:#B84A2E;color:#fff;align-self:flex-start;border-bottom-left-radius:8px}
.stamp{position:absolute;bottom:48px;right:48px;background:#B84A2E;color:#fff;border:7px solid ${palette.border};border-radius:22px;padding:18px 42px;font-size:52px;font-weight:900;letter-spacing:2px;transform:rotate(-8deg);opacity:0}
.split{border:5px solid ${palette.border};border-radius:26px;padding:34px;opacity:0}
.split-bad{background:#FBEAE6;color:#141413}
.split-good{background:#E9F5EE;color:#141413}
</style></head><body><div id="stage">
<div class="top-progress-bg"><div id="top-progress-fill"></div></div>
<div class="brand-chip">${logoDataUrl ? `<img src="${logoDataUrl}" />` : `<b>Catatan Company</b>`}</div>
<div id="title-banner"><div class="kicker">${esc(script.kicker)}</div><div class="title">${esc(script.hookBanner)}</div></div>

<div id="main-card">
${script.sceneTheme === "chat_scam" ? `
  <div style="font-size:28px;font-weight:800;color:${palette.muted};border-bottom:3px solid ${palette.border};padding-bottom:18px;">Simulasi Chat Rekruter</div>
  <div id="el-1" class="bubble b-them">${esc(chats[0]?.text || "")}</div>
  <div id="el-2" class="bubble b-me">${esc(chats[1]?.text || "")}</div>
  <div id="el-3" class="bubble b-alert">${esc(chats[2]?.text || "")}</div>
  <div id="el-4" class="row-card"><div class="num">!</div><div><div style="font-size:32px;font-weight:900">${esc(r1.title)}</div><div style="font-size:26px;color:${palette.accent};font-weight:700">${esc(r1.sub)}</div></div></div>
` : script.sceneTheme === "remote_visa" ? `
  <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:3px solid ${palette.border};padding-bottom:18px;">
    <div style="font-size:32px;font-weight:900;color:${palette.accent}">PASSPORT • GLOBAL</div>
    <div style="font-size:26px;font-weight:800;background:${palette.accent};color:#fff;padding:8px 20px;border-radius:999px">${esc(script.destination || "REMOTE USD")}</div>
  </div>
  <div id="el-1" class="row-card"><div class="num">1</div><div><div style="font-size:32px;font-weight:900">${esc(r1.title)}</div><div style="font-size:26px;color:${palette.muted};font-weight:600">${esc(r1.sub)}</div></div></div>
  <div id="el-2" class="row-card"><div class="num">2</div><div><div style="font-size:32px;font-weight:900">${esc(r2.title)}</div><div style="font-size:26px;color:${palette.muted};font-weight:600">${esc(r2.sub)}</div></div></div>
  <div id="el-3" class="row-card"><div class="num">3</div><div><div style="font-size:32px;font-weight:900">${esc(r3.title)}</div><div style="font-size:26px;color:${palette.muted};font-weight:600">${esc(r3.sub)}</div></div></div>
  <div id="el-4" style="font-size:28px;font-weight:800;color:${palette.accent};text-align:center;opacity:0">Cek kesiapan global &amp; visa di CareerCoach AI</div>
` : script.sceneTheme === "before_after" ? `
  <div id="el-1" class="split split-bad"><div style="font-size:26px;font-weight:900;color:#9E3C23;margin-bottom:10px">${esc(script.beforeTitle || "DULU")}</div>${bBullets.map(x => `<div style="font-size:32px;font-weight:700;margin-top:10px">✕ ${esc(x)}</div>`).join("")}</div>
  <div id="el-2" class="split split-good"><div style="font-size:26px;font-weight:900;color:#1B7A46;margin-bottom:10px">${esc(script.afterTitle || "SEKARANG")}</div>${aBullets.map(x => `<div style="font-size:32px;font-weight:700;margin-top:10px">✓ ${esc(x)}</div>`).join("")}</div>
  <div id="el-3" class="row-card"><div class="num">AI</div><div><div style="font-size:32px;font-weight:900">${esc(r1.title)}</div><div style="font-size:26px;color:${palette.muted};font-weight:600">${esc(r1.sub)}</div></div></div>
  <div id="el-4" style="font-size:28px;font-weight:800;color:${palette.accent};text-align:center;opacity:0">Komen "AI" untuk link CareerCoach AI</div>
` : `
  <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:3px solid ${palette.border};padding-bottom:18px;">
    <div style="font-size:34px;font-weight:900">${esc(script.portfolioTitle || "BUKTI 3 PROYEK")}</div>
    <div style="font-size:24px;font-weight:800;background:#141413;color:#F4F1EA;padding:8px 18px;border-radius:999px">${esc(script.candidateName || "Raka")}</div>
  </div>
  <div id="el-1" class="row-card"><div class="num">1</div><div><div style="font-size:32px;font-weight:900">${esc(r1.title)}</div><div style="font-size:26px;color:${palette.muted};font-weight:600">${esc(r1.sub)}</div></div></div>
  <div id="el-2" class="row-card"><div class="num">2</div><div><div style="font-size:32px;font-weight:900">${esc(r2.title)}</div><div style="font-size:26px;color:${palette.muted};font-weight:600">${esc(r2.sub)}</div></div></div>
  <div id="el-3" class="row-card"><div class="num">3</div><div><div style="font-size:32px;font-weight:900">${esc(r3.title)}</div><div style="font-size:26px;color:${palette.muted};font-weight:600">${esc(r3.sub)}</div></div></div>
  <div id="el-4" style="font-size:28px;font-weight:800;color:${palette.accent};text-align:center;opacity:0">Komen "AI" untuk link CareerCoach AI</div>
`}
  <div id="stamp-badge" class="stamp">${esc(script.stampLabel || "LOLOS!")}</div>
</div>

<div id="caption-wrap"><div id="caption-pill"></div></div>
</div><script>
const WORDS=${JSON.stringify(words)};
const D=${duration.toFixed(3)};
const CHUNKS=[];let cur=[];
for(let i=0;i<WORDS.length;i++){cur.push(WORDS[i]);if(cur.length>=4||i===WORDS.length-1){CHUNKS.push({start:cur[0].start,end:cur[cur.length-1].end+0.25,words:cur});cur=[];}}
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const eo=t=>1-Math.pow(1-clamp(t,0,1),3);
const $=id=>document.getElementById(id);
window.__setTime=function(t){
  const p=t/D;
  $("top-progress-fill").style.width=(clamp(p,0,1)*100)+"%";
  const tb=eo(t/.35);
  $("title-banner").style.transform="translateY("+((1-tb)*-30)+"px) scale("+(0.92+0.08*tb)+")";
  const mc=eo(t/.45);
  $("main-card").style.transform="translateY("+((1-mc)*50)+"px) scale("+(1+Math.sin(p*Math.PI)*0.02)+")";
  ["el-1","el-2","el-3","el-4"].forEach((id,idx)=>{
    const el=$(id);if(!el)return;
    const st=0.14+idx*0.18;
    const k=eo((p-st)/0.07);
    el.style.opacity=String(k);
    el.style.transform="translateY("+((1-k)*36)+"px)";
  });
  const sp=eo((p-0.84)/0.05);
  const stEl=$("stamp-badge");
  stEl.style.opacity=String(sp);
  stEl.style.transform="rotate(-8deg) scale("+(1.5-0.5*sp)+")";
  const c=CHUNKS.find(x=>t>=x.start-0.05&&t<=x.end);
  if(!c)$("caption-pill").style.opacity="0";
  else{$("caption-pill").style.opacity="1";$("caption-pill").innerHTML=c.words.map(w=>'<span class="w '+(t>=w.start-0.03&&t<=w.end+0.06?'active':'')+'">'+w.text+'</span>').join("")}
};
window.__setTime(0);
</script></body></html>`;
}

function findBrowser() {
  for (const c of ["/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser", "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe"]) {
    if (fs.existsSync(c)) return c;
  }
  throw new Error("Chrome/Chromium tidak ditemukan.");
}
function getFreePort() {
  return new Promise((res, rej) => { const s = net.createServer(); s.listen(0, "127.0.0.1", () => { const a = s.address(); s.close(() => res(a.port)); }); s.on("error", rej); });
}
async function waitForJson(url) {
  const st = Date.now();
  while (Date.now() - st < 15000) { try { const r = await fetch(url); if (r.ok) return r.json(); } catch {} await new Promise((r) => setTimeout(r, 150)); }
  throw new Error("Timeout waiting for CDP");
}
function cdpClient(wsUrl) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl); let id = 1; const pending = new Map();
    ws.addEventListener("open", () => resolve({
      send(method, params = {}) { const cid = id++; return new Promise((res, rej) => { pending.set(cid, { res, rej }); ws.send(JSON.stringify({ id: cid, method, params })); }); },
      close() { try { ws.close(); } catch {} },
    }));
    ws.addEventListener("message", (ev) => { const m = JSON.parse(String(ev.data)); if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.rej(new Error(m.error.message)) : p.res(m.result); } });
    ws.addEventListener("error", reject);
  });
}

async function renderFrames(htmlPath, framesDir, duration, fps = 30) {
  fs.mkdirSync(framesDir, { recursive: true });
  const browser = findBrowser(); const port = await getFreePort();
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), "cc-reels-"));
  const proc = spawn(browser, [`--remote-debugging-port=${port}`, `--user-data-dir=${userData}`, "--headless=new", "--disable-gpu", "--no-sandbox", "--disable-dev-shm-usage", "--hide-scrollbars", "--window-size=1080,1920", "about:blank"], { stdio: "ignore" });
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
    const trends = await fetchCareerTrends();
    console.log(`Segment: ${seg.key} | Trends: ${trends.length}`);

    const script = await generateStoryboardScript(seg, trends);
    console.log(`Theme: ${script.sceneTheme} | Mood: ${script.mood} | Hook: ${script.hookBanner}`);

    const voWav = path.join(workDir, "vo.wav");
    const duration = await generateGeminiTts(script, voWav);
    const { bgmPath, popPath, dingPath } = generateBgmAndSfx(workDir, duration, script.mood);
    const words = buildWordsTimeline(script, duration);

    const logoPath = path.join(process.cwd(), "public", "catatancompany", "logo-inline.png");
    const logoDataUrl = fs.existsSync(logoPath) ? `data:image/png;base64,${fs.readFileSync(logoPath).toString("base64")}` : "";

    const htmlPath = path.join(workDir, "scene.html");
    fs.writeFileSync(htmlPath, buildHtml(script, words, duration, logoDataUrl), "utf8");
    const framesDir = path.join(workDir, "frames");
    await renderFrames(htmlPath, framesDir, duration, 30);

    const outMp4 = path.join(workDir, "out.mp4");
    const p1 = Math.round(duration * 0.14 * 1000);
    const p2 = Math.round(duration * 0.32 * 1000);
    const p3 = Math.round(duration * 0.50 * 1000);
    const dingMs = Math.round(duration * 0.84 * 1000);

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

    console.log(`Rendered MP4: ${(fs.statSync(outMp4).size / 1024 / 1024).toFixed(2)} MB`);
    if (DRY_RUN) { console.log("DRY_RUN=1, skip upload & publish."); return; }

    const upRes = await fetch(`${APP_URL}/api/cron/catatancompany-reels-upload-url`, {
      method: "POST",
      headers: { Authorization: `Bearer ${CRON_SECRET}`, "Content-Type": "application/json" },
      body: JSON.stringify({ fileName: `cc-reels-${Date.now()}.mp4` }),
    });
    const upData = await upRes.json();
    if (!upRes.ok || !upData.uploadUrl) throw new Error(`Gagal signed URL: ${JSON.stringify(upData)}`);

    const putRes = await fetch(upData.uploadUrl, { method: "PUT", headers: { "Content-Type": "video/mp4" }, body: fs.readFileSync(outMp4) });
    if (!putRes.ok) throw new Error(`Upload MP4 gagal: HTTP ${putRes.status}`);

    const pubRes = await fetch(`${APP_URL}/api/cron/catatancompany-reels-publish`, {
      method: "POST",
      headers: { Authorization: `Bearer ${CRON_SECRET}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        videoUrl: upData.publicUrl,
        r2Key: upData.r2Key,
        caption: `${script.captionLines}\n\n#catatancompany #tipskarir #carikerja #remotejob #talentup`,
        hookTitle: `[${script.sceneTheme}/${script.mood}] ${script.hookBanner}`,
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

main().catch((err) => { console.error(err); process.exit(1); });
