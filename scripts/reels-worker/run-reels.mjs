#!/usr/bin/env node
/**
 * Growth-First 4-Stage IG Reels Worker for @catatancompany (100% Free Cloud, Zero-VPS)
 *
 * Strategy:
 *   MONETIZE_MODE=grow (default) -> 0% jualan langsung! Fokus views, saves, diskusi, & followers dulu.
 *   MONETIZE_MODE=sell           -> Aktifkan saat akun sudah kuat (CTA Komen "AI" + careerclarity-app.vercel.app)
 *
 * Format (locked 1 paten format per mq-lTGn-ykM 77% rule):
 *   editorial_story (Modal Cerita vHlvwdyEhzg style — pure HTML/CSS/SVG, ~1-2 min render!)
 *
 * 4-Stage Creative Pipeline (replacing the old shallow 1-prompt tips generator!):
 *   Stage 1: Live multi-source research (Google News RSS + real live data from valid-job-finder!)
 *   Stage 2: Writer Room (Gemini Call #1) — pitch 5 diverse angles, self-critic 0-10, pick #1 winner
 *   Stage 3: Calm Documentary Scriptwriter (~127 WPM, Tested for Creators open-loop + anti-slop gate)
 *   Stage 4: Visual Director (Gemini Call #3) — map beats to Modal Cerita animated modules
 */

import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import {
  sanitizeNoDash,
  sanitizeCaption,
  generateGeminiTts,
  buildWordsTimeline,
  encodeWithStudioAudio,
} from "./audio.mjs";
import { buildEngineHtml } from "./engines.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..", "..");
const APP_URL = (process.env.APP_URL || "").replace(/\/$/, "");
const CRON_SECRET = (process.env.CRON_SECRET || "").trim();
const GEMINI_API_KEY = (process.env.GEMINI_API_KEY || "").trim();
const SLOT = process.env.REELS_SLOT || "manual";
const MONETIZE_MODE = process.env.MONETIZE_MODE === "sell" ? "sell" : "grow";
const REELS_MODE = process.env.REELS_MODE === "enqueue" ? "enqueue" : "publish";

function getToday1900WibIso() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === "year")?.value;
  const m = parts.find((p) => p.type === "month")?.value;
  const d = parts.find((p) => p.type === "day")?.value;
  return new Date(`${y}-${m}-${d}T19:00:00+07:00`).toISOString();
}
const DRY_RUN = process.env.DRY_RUN === "1";
const NO_TTS = process.env.NO_TTS === "1";
const MOCK_DATA_REEL = process.env.MOCK_DATA_REEL === "1";
const PROBE_ONLY = process.env.PROBE_ONLY === "1";
const OUT_DIR = (process.env.OUT_DIR || "").trim();

if (!NO_TTS && !MOCK_DATA_REEL && !GEMINI_API_KEY) throw new Error("GEMINI_API_KEY belum diset.");
if (!DRY_RUN && (!APP_URL || !CRON_SECRET)) throw new Error("APP_URL atau CRON_SECRET belum diset.");

const TEXT_MODELS = ["gemini-3.5-flash-lite", "gemini-flash-latest", "gemini-3.1-flash-lite"];
const SLOP_RE = /\b(frustrasi|tautan|kompetensimu|menumpuk di folder|melainkan|menggunakan|sehingga|oleh karena itu|tidak sedikit|di era|tahukah kamu|sering heran|pernah merasa|game-changer|buka potensimu)\b|\u2014|\u2013/i;

// Stage 1: Real multi-source research (zero personal data, zero fabricated stats!)
async function gatherResearch() {
  const news = [];
  try {
    const q = encodeURIComponent("dunia kerja OR PHK OR gaji OR remote work OR HRD Indonesia");
    const res = await fetch(`https://news.google.com/rss/search?q=${q}&hl=id&gl=ID&ceid=ID:id`, {
      signal: AbortSignal.timeout(8000),
    });
    if (res.ok) {
      const xml = await res.text();
      for (const m of xml.matchAll(/<item>[\s\S]*?<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/gi)) {
        const t = m[1].replace(/<[^>]+>/g, "").replace(/\s+-\s+[^-]+$/, "").trim();
        if (t && news.length < 6) news.push(t);
      }
    }
  } catch {}

  let jobStats = null;
  try {
    const scannerPath = path.join(REPO_ROOT, ".agents", "skills", "valid-job-finder", "scan-jobs.mjs");
    if (fs.existsSync(scannerPath)) {
      const mod = await import(pathToFileURL(scannerPath).href);
      const scan = await mod.scanValidJobs({ limit: 4, includeLinkedin: false, verifyLive: false });
      const totalOpen = (scan.boards_summary || []).reduce((s, b) => s + (Number(b.total_open) || 0), 0);
      const okBoards = (scan.boards_summary || []).filter((b) => b.ok).length;
      if (totalOpen > 0) {
        jobStats = {
          boardsChecked: okBoards,
          totalOpen,
          eligibleIndonesia: scan.eligible_count,
          rejectedStaleOrPlaceholder: scan.rejected_scam_or_closed,
        };
      }
    }
  } catch {}

  let winningThreads = [];
  let audienceQuestions = [];
  if (APP_URL && CRON_SECRET) {
    try {
      const wRes = await fetch(`${APP_URL}/api/cron/catatancompany-winners`, {
        headers: { Authorization: `Bearer ${CRON_SECRET}` },
        signal: AbortSignal.timeout(8000),
      });
      if (wRes.ok) {
        const wJson = await wRes.json();
        winningThreads = Array.isArray(wJson.winners) ? wJson.winners : [];
        audienceQuestions = Array.isArray(wJson.audienceQuestions) ? wJson.audienceQuestions : [];
      }
    } catch {}
  }

  return { news, jobStats, winningThreads, audienceQuestions };
}

async function callGeminiJson(prompt, temp = 0.85) {
  let lastErr = "Gemini gagal merespons.";
  for (const model of TEXT_MODELS) {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(GEMINI_API_KEY)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          generationConfig: { temperature: temp, responseMimeType: "application/json" },
        }),
        signal: AbortSignal.timeout(60000),
      }
    );
    const json = await res.json().catch(() => ({}));
    if (!res.ok) { lastErr = json?.error?.message || `${model}: HTTP ${res.status}`; continue; }
    const raw = json?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    if (!raw) { lastErr = `${model}: respons kosong`; continue; }
    return JSON.parse(raw);
  }
  throw new Error(lastErr);
}

// Verified real-data sample from 26 Des 2026 scan (788 -> 197 -> 94!)
function getVerifiedDataPilot() {
  return {
    contentMode: "explainer",
    showSticker: true,
    stickerRole: "HR Global",
    sourceBadge: "DATA SCAN 9 BOARD",
    disclaimer: "Catatan Company • Data asli scan 9 ATS publik global (26 Des 2026)",
    kicker: "INVESTIGASI LOKER",
    hookBanner: "788 → 94",
    endQuestion: `Mau aku bongkar 10 perusahaan remote<br/><span style="color:#6ECF8E">yang beneran ramah Indonesia berikutnya?</span>`,
    ttsLines: [
      { speaker: "Narator", text: "Hari ini aku ngecek 788 lowongan dari 9 perusahaan remote global." },
      { speaker: "Narator", text: "Yang beneran masih buka dan nerima orang Indonesia? Cuma 94." },
      { speaker: "Narator", text: "Banyak iklan terlihat terbuka untuk semua negara. Tapi begitu dibuka, isinya terkunci: hanya Amerika, Eropa, atau negara tertentu." },
      { speaker: "Narator", text: "Belum lagi 103 lowongan yang udah lewat 120 hari, atau cuma formulir daftar tunggu sejak 2025." },
      { speaker: "Narator", text: "Jadi kalau kamu sering ditolak kerja remote, belum tentu karena skill kamu kurang. Mungkin dari awal pintunya memang terkunci." },
    ],
    scenes: [
      {
        type: "icon_grid",
        theme: "light",
        eyebrow: "Temuan nyata hari ini",
        bigFrom: "788",
        bigTo: "94",
        unit: "loker aktif & terbuka untuk Indonesia",
        totalIcons: 20,
        activeIcons: 2,
        note: "Sumber: 9 ATS publik global (GitLab, Canonical, Buffer, Oyster, dll.)",
      },
      {
        type: "window_typewriter",
        theme: "slate",
        eyebrow: "Isi yang sering disembunyikan",
        winTitle: "cek-lokasi-loker.sh",
        lines: [
          { text: "Linear • London", tag: "TERKUNCI", tone: "bad" },
          { text: "GitLab • South Korea", tag: "TERKUNCI", tone: "bad" },
          { text: "Remote • US / EU Only", tag: "TERKUNCI", tone: "bad" },
          { text: "Canonical • Worldwide", tag: "TERBUKA", tone: "ok" },
        ],
        footer: "Status asli dari board publik • dicek sebelum dilamar",
      },
      {
        type: "node_diagram",
        theme: "espresso",
        eyebrow: "Kenapa sisanya tinggal 94?",
        nodes: [
          { val: "788", label: "Total lowongan terbuka", tone: "neutral" },
          { val: "197", label: "Lolos cek lokasi Indonesia / Global", tone: "neutral" },
          { val: "94", label: "Sisa aktif (103 lama / form tunggu dibuang)", tone: "ok" },
        ],
        note: "Contoh: formulir daftar tunggu yang masih nongol sejak September 2025",
      },
      {
        type: "bar_compare",
        theme: "slate",
        eyebrow: "Bukan cuma soal skill",
        bars: [
          { label: "Terlihat terbuka di judul", valueText: "100%", pct: 100, tone: "bad" },
          { label: "Lolos filter lokasi & global", valueText: "25%", pct: 25, tone: "warn" },
          { label: "Benar-benar aktif (< 120 hari)", valueText: "12%", pct: 12, tone: "ok" },
        ],
        note: "Dari awal, hampir 9 dari 10 lowongan memang bukan pintumu",
      },
    ],
    captionLines: "Hari ini aku ngecek 788 lowongan dari 9 perusahaan remote global. Yang beneran masih buka dan nerima Indonesia cuma 94.\n\nSisanya? Banyak yang diam-diam ngunci lokasi ke Eropa, Amerika, atau Korea, ditambah 103 lowongan lama lewat 120 hari dan form daftar tunggu sejak 2025.\n\nJadi kalau apply remote sering sunyi, belum tentu skill kamu kurang. Kadang pintunya memang terkunci dari awal. Mau aku bongkar daftar perusahaan remote yang ramah Indonesia berikutnya?\n\n#catatancompany #kerjaremote #duniakerja #tipskarir",
  };
}

// Stages 2 -> 3 -> 4 (separate focused Gemini calls — NEVER 1 shallow prompt!)
async function runCreativePipeline(research) {
  const dataBlock = [
    research.jobStats
      ? `DATA PRIMER SCANNER HARI INI (100% asli, boleh dikutip!): ${research.jobStats.boardsChecked} perusahaan remote global, total ${research.jobStats.totalOpen} lowongan terbuka, ${research.jobStats.eligibleIndonesia} lolos filter lokasi Indonesia/Global, ${research.jobStats.rejectedStaleOrPlaceholder} dibuang karena >120 hari / form tunggu.`
      : "",
    research.winningThreads?.length
      ? `HOOK THREADS @catatancompany YANG TERBUKTI MENANG (boleh diadaptasi jadi video!):\n${research.winningThreads.map((w, i) => `${i + 1}. [${w.views} views, ${w.replies} reply] ${w.text}`).join("\n")}`
      : "",
    research.audienceQuestions?.length
      ? `PERTANYAAN NYATA DARI KOMENTAR AUDIENS (prioritaskan jika relevan!):\n${research.audienceQuestions.map((q, i) => `${i + 1}. ${q}`).join("\n")}`
      : "",
    research.news.length
      ? `BERITA DUNIA KERJA INDONESIA TERKINI:\n${research.news.map((t, i) => `${i + 1}. ${t}`).join("\n")}`
      : "",
  ].filter(Boolean).join("\n\n");

  // Stage 2: Writer Room — Pitch 5 diverse angles across 3 viral formats (taxonomy from 12+ ref videos!)
  const pitchPrompt = `Kamu adalah Writer Room kreatif akun Instagram Reels @catatancompany.
Tujuannya SAAT INI adalah **PERTUMBUHAN ORGANIK & FOLLOWERS** (BUKAN jualan kursus/aplikasi!).

BAHAN RISET NYATA HARI INI:
${dataBlock || "Gunakan fenomena nyata psikologi kerja, budaya kantor Indonesia, atau kisah perusahaan dunia."}

Buat 5 IDE CERITA berbeda memakai 5 lensa ini (dan tandai contentMode masing-masing):
1. Investigasi Data Nyata -> contentMode: "explainer" (Tested for Creators: angka kontras + bongkar mitos)
2. Micro-Storytelling Konflik & Twist -> contentMode: "micro_story" (ala Pak Sutrisno/Lanang & lewatmalam.id: langsung di tengah konflik kantor Indonesia di detik 0-3 + plot twist akhir!)
3. Dual-Card Contrast -> contentMode: "contrast_duo" (ala Dina vs Raka / Nara vs Dimas: 2 karakter Indonesia dengan kondisi awal sama, hasil karier ekstrem beda, tutup pertanyaan pilihan biner!)
4. Kisah / Ironi Perusahaan -> contentMode: "micro_story" (Modal Cerita: keputusan kecil yang berdampak besar)
5. Fenomena Kantor Diam-diam -> contentMode: "explainer" (realita HR/probation/WA kantor tanpa klise motivator)

Nilai tiap ide (skor 0-10): hindari topik klise "3 tips lolos interview / CV bagus gagal ATS". Utamakan konflik spesifik kultur kerja Indonesia (grup WA kantor, probation, slip gaji, interview user, cuti). Pilih HANYA 1 pemenang terbaik yang langsung jelas di Frame 0 tanpa suara!

Kembalikan HANYA JSON valid:
{
  "pitches": [
    { "lens": "...", "contentMode": "explainer|micro_story|contrast_duo", "angle": "...", "frame0Visual": "...", "score": 8 }
  ],
  "winner": {
    "lens": "...",
    "contentMode": "explainer|micro_story|contrast_duo",
    "angle": "...",
    "hookLine": "kalimat pembuka in-medias-res tajam berbasis konflik/dialog/fakta",
    "openLoop": "pertanyaan/teka-teki yang bikin penonton nonton sampai akhir",
    "whyItWins": "1 kalimat alasan"
  }
}`.trim();

  const room = await callGeminiJson(pitchPrompt, 0.92);
  const contentMode = ["explainer", "micro_story", "contrast_duo"].includes(room?.winner?.contentMode)
    ? room.winner.contentMode
    : "explainer";
  console.log("WRITER_ROOM_WINNER:", contentMode, "|", room?.winner?.lens, "|", room?.winner?.angle);

  // Stage 3: Calm Documentary / Micro-Story Scriptwriter (~127 WPM)
  const sellRule = MONETIZE_MODE === "sell"
    ? 'Boleh tutup CAPTION dengan 1 baris halus ke https://careerclarity-app.vercel.app/ + ajakan komen "AI".'
    : 'FASE PERTUMBUHAN: DILARANG jualan, DILARANG sebut produk/aplikasi/Career Coach AI/link di naskah maupun caption! Tutup dengan pertanyaan diskusi / pilihan biner (untuk contrast_duo) atau ajakan ikuti seri berikutnya.';

  const modeRule = contentMode === "micro_story"
    ? `MODE MICRO-STORYTELLING (ala Pak Sutrisno & lewatmalam.id):
- Mulai LANGSUNG di tengah konflik/kejadian (in-medias-res) dengan tokoh Indonesia biasa (contoh: Raka, Nadia, Pak Hendra).
- Ada 1 detail spesifik/bukti (pesan WA, tanggal, email) + 1 PLOT TWIST tajam di baris 4-5!`
    : contentMode === "contrast_duo"
      ? `MODE DUAL-CARD CONTRAST (ala Dina vs Raka / Nara vs Dimas):
- Bandingkan 2 orang Indonesia dengan kondisi awal sama persis (mis. sama-sama lulus baru / sama-sama 2 tahun kerja).
- Tunjukkan 1 perbedaan keputusan kecil yang bikin hasilnya bertolak belakang, lalu tutup dengan pertanyaan biner ("Kamu lebih mirip X atau Y?").`
      : `MODE EXPLAINER DATA / MITOS (ala Tested for Creators):
- Bongkar 1 kesalahpahaman dunia kerja dengan kontras angka/fakta nyata (jangan mengarang survei palsu!).`;

  const scriptPrompt = `Kamu adalah penulis skrip pendek @catatancompany (gaya Modal Cerita × Tested for Creators × Micro-Storytelling Indonesia).
IDE PEMENANG:
- Mode: ${contentMode}
- Lensa: ${room?.winner?.lens}
- Angle: ${room?.winner?.angle}
- Hook: ${room?.winner?.hookLine}
- Open loop: ${room?.winner?.openLoop}

${modeRule}

BAHAN RISET (DILARANG mengarang angka statistik di luar ini; untuk micro_story/contrast_duo boleh pakai cerita ilustratif realistis & tulis jujur di disclaimer):
${dataBlock || "Hindari angka persen survei palsu. Pakai fakta umum logis atau ilustrasi fiktif realistis."}

ATURAN KETAT:
- Total 55-82 kata saja (~26-34 detik di 127 WPM).
- Pecah jadi 5 baris pendek di "ttsLines" (semuanya speaker: "Narator", tenang, jujur, anti-guru!).
- Kalimat pendek tajam + kontras spesifik.
- HARAM kata esai/AI: "frustrasi", "tautan", "kompetensimu", "melainkan", "menggunakan", "sehingga", "di era", "Tahukah kamu", "Sering heran", "Pernah merasa", em-dash (—/–).
- ${sellRule}

Kembalikan HANYA JSON valid:
{
  "kicker": "2 kata kapital (cth: INVESTIGASI KERJA)",
  "sourceBadge": "maks 18 char (cth: DATA & RISET)",
  "disclaimer": "1 baris jujur tentang sumber/ilustrasi",
  "endQuestion": "pertanyaan pendek 2 baris (boleh pakai <br/>)",
  "ttsLines": [
    { "speaker": "Narator", "text": "Hook 1-2 kalimat kontras tajam." },
    { "speaker": "Narator", "text": "Fakta/detail spesifik." },
    { "speaker": "Narator", "text": "Eskalasi / sisi tersembunyi." },
    { "speaker": "Narator", "text": "Twist / analogi tajam." },
    { "speaker": "Narator", "text": "1 kalimat punchline pendek yang nempel." }
  ],
  "captionLines": "3 paragraf pendek santai Bahasa Indonesia dipisah \\n\\n, tanpa em-dash, tanpa markdown bold/italic."
}`.trim();

  let script = await callGeminiJson(scriptPrompt, 0.78);
  const fullBody = (script.ttsLines || []).map((l) => l.text).join(" ");
  if (SLOP_RE.test(fullBody)) {
    console.warn("ANTI_SLOP_RETRY triggered");
    script = await callGeminiJson(
      scriptPrompt + `\n\nREVISI WAJIB: Draf sebelumnya mengandung kata terlarang. Tulis ulang 100% bahasa lisan Indonesia santai!`,
      0.8
    );
  }

  // Stage 4: Visual Director (map script beats to Modal Cerita animated modules!)
  const sceneGuide = contentMode === "micro_story"
    ? `Utamakan kombinasi "story_beat" (boleh theme "flashback" untuk kilas balik!), "chat_thread" (bukti WA/email), dan "concept_card" untuk punchline twist!`
    : contentMode === "contrast_duo"
      ? `WAJIB masukkan minimal 1 "split_compare" (2 orang kondisi sama, hasil kontras), plus "chat_thread" atau "bar_compare" dan "concept_card"!`
      : `Utamakan kombinasi "icon_grid", "window_typewriter", "node_diagram", atau "bar_compare"!`;

  const visualPrompt = `Kamu adalah Visual Director @catatancompany (gaya Modal Cerita HTML/CSS/SVG).
Mode episode ini: **${contentMode}**.
${sceneGuide}
Ubah naskah berikut menjadi tepat 4 scene berurutan dengan tipe berbeda-beda (variasikan tema: "light", "slate", "espresso", atau "flashback" khusus kilas balik cerita).
Scene 1 WAJIB terbaca jelas di Frame 0 tanpa suara!

NASKAH:
${(script.ttsLines || []).map((l, i) => `${i + 1}. ${l.text}`).join("\n")}

PILIHAN TIPE SCENE:
- "icon_grid": { "type": "icon_grid", "theme": "light|slate|espresso", "stickerPose": "explain|shock", "eyebrow": "...", "bigFrom": "...", "bigTo": "...", "unit": "...", "totalIcons": 20, "activeIcons": 3, "note": "..." }
- "window_typewriter": { "type": "window_typewriter", "theme": "slate|espresso", "stickerPose": "skeptic", "eyebrow": "...", "winTitle": "nama-file", "lines": [{ "text": "maks 24 char", "tag": "1 KATA", "tone": "bad|ok|warn" }], "footer": "..." }
- "node_diagram": { "type": "node_diagram", "theme": "light|slate|espresso", "stickerPose": "shock", "eyebrow": "...", "nodes": [{ "val": "maks 6 char", "label": "maks 30 char", "tone": "neutral|bad|ok" }], "note": "..." }
- "bar_compare": { "type": "bar_compare", "theme": "light|slate|espresso", "stickerPose": "smirk", "eyebrow": "...", "bars": [{ "label": "maks 26 char", "valueText": "maks 8 char", "pct": 75, "tone": "bad|ok" }], "note": "..." }
- "concept_card": { "type": "concept_card", "theme": "light|slate|espresso", "stickerPose": "smirk", "eyebrow": "...", "headline": "maks 52 char", "italicNote": "maks 40 char" }
- "chat_thread": { "type": "chat_thread", "theme": "light|slate|espresso", "eyebrow": "...", "channel": "Grup Kantor / Email HR", "meta": "Ilustrasi", "messages": [{ "sender": "Nama", "side": "left|right", "tone": "normal|warn", "text": "maks 58 char", "time": "09.12" }], "note": "..." }
- "split_compare": { "type": "split_compare", "theme": "light|slate|espresso", "eyebrow": "...", "left": { "name": "Budi", "tag": "OPSI A", "tone": "bad|good", "points": ["poin 1", "poin 2"], "result": "Hasil akhir" }, "right": { "name": "Sari", "tag": "OPSI B", "tone": "good|bad", "points": ["poin 1", "poin 2"], "result": "Hasil akhir" }, "note": "..." }
- "story_beat": { "type": "story_beat", "theme": "espresso|slate|flashback|light", "eyebrow": "...", "stamp": "SENIN 09.12 / FLASHBACK", "quote": "maks 82 char", "speaker": "- Nama Peran", "note": "..." }

Kembalikan HANYA JSON valid:
{ "scenes": [ ...4 scene objects... ] }`.trim();

  const vis = await callGeminiJson(visualPrompt, 0.72);
  script.contentMode = contentMode;
  // Opsi A: Sticker kartun + badge kredensial HANYA muncul untuk episode explainer!
  script.showSticker = contentMode === "explainer";
  const topicText = `${room?.winner?.lens || ""} ${room?.winner?.angle || ""} ${script.kicker || ""}`.toLowerCase();
  script.stickerRole = /(skill|komunikasi|leader|tim|presentasi|produktiv|belajar|meeting|growth)/i.test(topicText)
    ? "Trainer"
    : /(interview|cv|ats|gaji|nego|karir|promosi|pivot|lamaran|resign|portofolio)/i.test(topicText)
      ? "Career Coach"
      : "HR Global";
  script.scenes = Array.isArray(vis?.scenes) && vis.scenes.length >= 2 ? vis.scenes.slice(0, 5) : getVerifiedDataPilot().scenes;
  script.captionLines = sanitizeCaption(script.captionLines || "");
  if (MONETIZE_MODE === "sell" && !/careerclarity-app\.vercel\.app/i.test(script.captionLines)) {
    script.captionLines += '\n\nCek langsung: https://careerclarity-app.vercel.app/';
  }
  return script;
}

function findBrowser() {
  for (const c of [
    "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  ]) if (fs.existsSync(c)) return c;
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
    const ws = new WebSocket(wsUrl); let id = 1; const pending = new Map(); const errs = [];
    ws.addEventListener("open", () => resolve({
      errs,
      send(method, params = {}) { const cid = id++; return new Promise((res, rej) => { pending.set(cid, { res, rej }); ws.send(JSON.stringify({ id: cid, method, params })); }); },
      close() { try { ws.close(); } catch {} },
    }));
    ws.addEventListener("message", (ev) => {
      const m = JSON.parse(String(ev.data));
      if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.rej(new Error(m.error.message)) : p.res(m.result); }
      else if (m.method === "Runtime.exceptionThrown") errs.push(m.params?.exceptionDetails?.text || "JS exception");
    });
    ws.addEventListener("error", reject);
  });
}

async function renderScene(htmlPath, framesDir, duration, fps) {
  fs.mkdirSync(framesDir, { recursive: true });
  const browser = findBrowser(); const port = await getFreePort();
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), "cc-reels-"));
  const proc = spawn(browser, [
    `--remote-debugging-port=${port}`, `--user-data-dir=${userData}`,
    "--headless=new", "--disable-gpu", "--no-sandbox", "--disable-dev-shm-usage",
    "--hide-scrollbars", "--allow-file-access-from-files", "--window-size=1080,1920", "about:blank",
  ], { stdio: "ignore" });
  try {
    const targets = await waitForJson(`http://127.0.0.1:${port}/json/list`);
    const page = targets.find((t) => t.type === "page") ?? targets[0];
    const cdp = await cdpClient(page.webSocketDebuggerUrl);
    await cdp.send("Page.enable"); await cdp.send("Runtime.enable");
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1080, height: 1920, deviceScaleFactor: 1, mobile: false });
    await cdp.send("Page.navigate", { url: pathToFileURL(htmlPath).href });
    await new Promise((r) => setTimeout(r, 600));

    if (PROBE_ONLY) {
      for (const f of [0.02, 0.30, 0.56, 0.80, 0.96]) {
        await cdp.send("Runtime.evaluate", { expression: `window.__setTime(${(duration * f).toFixed(2)})` });
        await new Promise((r) => setTimeout(r, 60));
        const shot = await cdp.send("Page.captureScreenshot", { format: "jpeg", quality: 86 });
        const out = path.join(OUT_DIR || framesDir, `probe_story_${Math.round(f * 100)}.jpg`);
        fs.writeFileSync(out, Buffer.from(shot.data, "base64"));
        console.log(`PROBE_OK: ${out}`);
      }
      if (cdp.errs.length) console.warn("JS_ERRORS:", cdp.errs);
      cdp.close();
      return;
    }

    const total = Math.round(duration * fps);
    const st = Date.now();
    for (let i = 0; i < total; i++) {
      await cdp.send("Runtime.evaluate", { expression: `window.__setTime(${(i / fps).toFixed(4)})` });
      const shot = await cdp.send("Page.captureScreenshot", { format: "jpeg", quality: 85 });
      fs.writeFileSync(path.join(framesDir, `f_${String(i).padStart(5, "0")}.jpg`), Buffer.from(shot.data, "base64"));
      if (i % 150 === 0 || i === total - 1) console.log(`Frame ${i + 1}/${total} (${((Date.now() - st) / 1000).toFixed(1)}s)`);
    }
    if (cdp.errs.length) console.warn("JS_ERRORS:", cdp.errs);
    cdp.close();
  } finally {
    try { proc.kill("SIGKILL"); } catch {}
    try { fs.rmSync(userData, { recursive: true, force: true }); } catch {}
  }
}

async function main() {
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "cc-story-job-"));
  try {
    console.log(`Mode: ${MONETIZE_MODE} | Engine: editorial_story | Slot: ${SLOT}`);
    const script = MOCK_DATA_REEL
      ? getVerifiedDataPilot()
      : await runCreativePipeline(await gatherResearch());

    const voWav = path.join(workDir, "vo.wav");
    const hasTts = !NO_TTS && !MOCK_DATA_REEL && Boolean(GEMINI_API_KEY);
    const speechDuration = hasTts
      ? await generateGeminiTts(script, voWav, GEMINI_API_KEY)
      : Math.max(24, Math.min(34, (script.ttsLines || []).map((l) => (typeof l === "string" ? l : l?.text || "")).join(" ").split(/\s+/).filter(Boolean).length / 2.15 || 28));
    const totalDuration = Number((speechDuration + 2.8).toFixed(2));
    const words = buildWordsTimeline(script, speechDuration);

    const pubAssets = path.join(REPO_ROOT, "public", "catatancompany");
    const avatarPath = path.join(pubAssets, "avatar.png");
    const stickerDir = path.join(__dirname, "stickers");
    const stickers = {};
    for (const pose of ["explain", "skeptic", "shock", "smirk"]) {
      const pPng = path.join(stickerDir, `${pose}.png`);
      const pWebp = path.join(stickerDir, `${pose}.webp`);
      if (fs.existsSync(pWebp)) stickers[pose] = `data:image/webp;base64,${fs.readFileSync(pWebp).toString("base64")}`;
      else if (fs.existsSync(pPng)) stickers[pose] = `data:image/png;base64,${fs.readFileSync(pPng).toString("base64")}`;
    }
    const assets = {
      avatar: fs.existsSync(avatarPath) ? `data:image/png;base64,${fs.readFileSync(avatarPath).toString("base64")}` : "",
      stickers: Object.keys(stickers).length ? stickers : null,
    };

    const htmlPath = path.join(workDir, "scene.html");
    fs.writeFileSync(htmlPath, buildEngineHtml("editorial_story", script, words, totalDuration, speechDuration, assets, MONETIZE_MODE), "utf8");

    const framesDir = path.join(workDir, "frames");
    const fps = 24;
    await renderScene(htmlPath, framesDir, totalDuration, fps);
    if (PROBE_ONLY) return;

    const outMp4 = path.join(workDir, "out.mp4");
    encodeWithStudioAudio({
      framesDir,
      fps,
      voWav: hasTts ? voWav : null,
      duration: totalDuration,
      speechEnd: speechDuration,
      outMp4,
      sceneCount: (script.scenes || []).length,
    });

    console.log(`Rendered MP4: ${(fs.statSync(outMp4).size / 1024 / 1024).toFixed(2)} MB (${totalDuration}s @ ${fps}fps)`);
    if (OUT_DIR) {
      fs.mkdirSync(OUT_DIR, { recursive: true });
      const dst = path.join(OUT_DIR, "cc_editorial_story_pilot.mp4");
      fs.copyFileSync(outMp4, dst);
      console.log(`SAVED_MP4: ${dst}`);
    }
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

    const scheduledAt = REELS_MODE === "enqueue" ? getToday1900WibIso() : undefined;
    const pubRes = await fetch(`${APP_URL}/api/cron/catatancompany-reels-publish`, {
      method: "POST",
      headers: { Authorization: `Bearer ${CRON_SECRET}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        mode: REELS_MODE,
        scheduledAt,
        videoUrl: upData.publicUrl,
        r2Key: upData.r2Key,
        caption: script.captionLines,
        hookTitle: `[${script.contentMode || "editorial_story"}/${MONETIZE_MODE}] ${sanitizeNoDash(script.kicker || "STORY")}`,
        segment: "editorial_growth",
        slot: SLOT,
      }),
    });
    const pubData = await pubRes.json();
    if (!pubRes.ok) throw new Error(`${REELS_MODE === "enqueue" ? "Enqueue" : "Publish"} Reels gagal: ${JSON.stringify(pubData)}`);
    console.log(REELS_MODE === "enqueue" ? "QUEUED:" : "PUBLISHED:", JSON.stringify(pubData));
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
}

main().catch((err) => { console.error(err); process.exit(1); });
