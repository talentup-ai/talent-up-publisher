#!/usr/bin/env node
/**
 * Autonomous Multi-Engine IG Reels Studio Worker for @catatancompany (100% Free Cloud)
 *
 * Content Pillar Mix (exact 20-slot rotation = 55% : 25% : 20%):
 *   - 55% (11/20) Karir & Jobseeker Lokal (CV/ATS, interview, gaji, probation, burnout, scam, 20/80)
 *   - 25% ( 5/20) Remote Job & Kerja Luar Negeri / Visa
 *   - 20% ( 4/20) HR, Leadership & B2B Corporate Training
 *
 * Visual Engine Rotation (5 Studio Engines):
 *   diorama_3d | dual_card_psych | office_padlock | dark_spotlight | editorial_cutaway
 *
 * Supports local safe verification flags:
 *   DRY_RUN=1               -> skip upload & publish
 *   NO_TTS=1                -> skip Gemini API & use mock storyboard + BGM/SFX
 *   PREVIEW_ENGINE=<name>   -> force a specific engine (auto | one of 5)
 *   PROBE_ONLY=1            -> capture 2 probe JPGs per engine instead of encoding MP4
 *   OUT_DIR=<path>          -> save probe images or MP4 locally
 */

import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import {
  sanitizeNoDash,
  sanitizeCaption,
  generateGeminiTts,
  generateBgmAndSfx,
  buildWordsTimeline,
} from "./audio.mjs";
import { buildEngineHtml, ALL_ENGINES } from "./engines.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP_URL = (process.env.APP_URL || "").replace(/\/$/, "");
const CRON_SECRET = (process.env.CRON_SECRET || "").trim();
const GEMINI_API_KEY = (process.env.GEMINI_API_KEY || "").trim();
const SLOT = process.env.REELS_SLOT || "manual";
const DRY_RUN = process.env.DRY_RUN === "1";
const NO_TTS = process.env.NO_TTS === "1";
const PROBE_ONLY = process.env.PROBE_ONLY === "1";
const OUT_DIR = (process.env.OUT_DIR || "").trim();
const ENGINE_OVERRIDE = (process.env.PREVIEW_ENGINE || "").trim();

if (!NO_TTS && !GEMINI_API_KEY) throw new Error("GEMINI_API_KEY belum diset.");
if (!DRY_RUN && (!APP_URL || !CRON_SECRET)) throw new Error("APP_URL atau CRON_SECRET belum diset.");

// Exact 20-slot rotation: 11 Lokal (55%), 5 Remote/LN (25%), 4 HR/B2B (20%)
const PILLAR_PLAN = [
  { pillar: "lokal", key: "ats_parser", label: "CV Bagus Gagal ATS", focus: "Format 1 kolom & keyword lolos ATS (CareerCoach AI)", engine: "editorial_cutaway" },
  { pillar: "lokal", key: "apply_20_80", label: "100x Apply Acak vs 20/80", focus: "Apply terarah pakai CV ATS, bukti kerja, dan jalur ordal (CDP & CareerCoach AI)", engine: "diorama_3d" },
  { pillar: "remote", key: "remote_global", label: "Kerja Remote Gaji Global", focus: "CV standar global & kesiapan lintas zona waktu", engine: "dual_card_psych" },
  { pillar: "lokal", key: "offering_lock", label: "Negosiasi Gaji / Offering Buntu", focus: "Bukti nilai & strategi negosiasi gaji saat offering", engine: "office_padlock" },
  { pillar: "hr_b2b", key: "hr_bottleneck", label: "Bottleneck Rekrutmen HRD", focus: "Sistem seleksi rapi & EVP kredibel (B2B HR Systems Talent Up)", engine: "editorial_cutaway" },
  { pillar: "lokal", key: "silent_resign", label: "Burnout & Resign Diam-Diam", focus: "Ketimpangan beban vs gaji & kapan waktunya pindah terencana", engine: "dark_spotlight" },
  { pillar: "lokal", key: "fresh_grad_proof", label: "Fresh Graduate CV Kosong", focus: "Bukti 3 proyek nyata 1 halaman pengganti pengalaman", engine: "dual_card_psych" },
  { pillar: "remote", key: "visa_readiness", label: "Kerja Luar Negeri & Sponsor Visa", focus: "Kesiapan skill, bahasa Inggris, dan jalur visa sponsorship", engine: "diorama_3d" },
  { pillar: "lokal", key: "job_scam", label: "Deteksi Loker Bodong / Scam", focus: "Red flag rekruter minta transfer & cek lewat Job Fit/Scam Detector", engine: "office_padlock" },
  { pillar: "hr_b2b", key: "evp_gap", label: "EVP Credibility Gap Perusahaan", focus: "Kenapa kandidat top kabur saat probation (HR Audit & Training)", engine: "dark_spotlight" },
  { pillar: "lokal", key: "switch_30", label: "Switch Career Usia 30+", focus: "Narasi transisi skill relevan & portofolio mini", engine: "dual_card_psych" },
  { pillar: "lokal", key: "probation_fail", label: "Lolos Masa Probation 3 Bulan", focus: "Komunikasi BLUF & metrik quick-win 90 hari pertama", engine: "office_padlock" },
  { pillar: "remote", key: "english_interview", label: "Interview Bahasa Inggris Praktis", focus: "Latihan jawaban tajam & percaya diri (English Training & Mock Interview AI)", engine: "dual_card_psych" },
  { pillar: "lokal", key: "pdf_email_error", label: "Email Lamaran Kosong & PDF Berat", focus: "Body email ringkas & ukuran PDF ramah HRD", engine: "editorial_cutaway" },
  { pillar: "hr_b2b", key: "payroll_pkwt", label: "Risiko PKWT & PPh 21", focus: "Kepatuhan administrasi kontrak agar bebas konflik HR", engine: "office_padlock" },
  { pillar: "lokal", key: "gaji_stagnan", label: "Gaji Stagnan 3 Tahun", focus: "Strategi naik kelas lewat bukti KPI & benchmark pasar", engine: "dark_spotlight" },
  { pillar: "remote", key: "wfh_vs_wfo", label: "Remote Dollar vs Lokal", focus: "Realita persaingan global & cara menonjolkan portofolio", engine: "diorama_3d" },
  { pillar: "lokal", key: "interview_user", label: "Mentok di Interview User", focus: "Simulasi interview suara & struktur jawaban berbasis dampak", engine: "diorama_3d" },
  { pillar: "remote", key: "overseas_cv", label: "Bedah CV Standar Eropa / Asia", focus: "Format ATS global bersih tanpa foto/tabel berat", engine: "editorial_cutaway" },
  { pillar: "hr_b2b", key: "training_impact", label: "Training Kantor Gak Ngefek", focus: "Corporate Training & BNSP ToT berbasis masalah nyata", engine: "dual_card_psych" },
];

const TEXT_MODELS = ["gemini-3.5-flash-lite", "gemini-flash-latest", "gemini-3.1-flash-lite"];

async function fetchCareerTrends(pillar) {
  try {
    const qStr = pillar === "remote"
      ? "remote work OR kerja luar negeri OR visa kerja Indonesia"
      : pillar === "hr_b2b"
      ? "HRD OR rekrutmen OR PHK OR PKWT Indonesia"
      : "karir OR lowongan kerja OR interview OR gaji Indonesia";
    const res = await fetch(
      `https://news.google.com/rss/search?q=${encodeURIComponent(qStr)}&hl=id&gl=ID&ceid=ID:id`,
      { signal: AbortSignal.timeout(7000) }
    );
    if (!res.ok) return [];
    const xml = await res.text();
    const out = [];
    for (const m of xml.matchAll(/<item>[\s\S]*?<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/gi)) {
      const t = m[1].replace(/<[^>]+>/g, "").replace(/\s+-\s+[^-]+$/, "").trim();
      if (t && out.length < 4) out.push(t);
    }
    return out;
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
          generationConfig: { temperature: 0.88, responseMimeType: "application/json" },
        }),
        signal: AbortSignal.timeout(60000),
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

function getMockScript(topic, engine) {
  return {
    engine,
    kicker: topic.pillar === "hr_b2b" ? "REALITA HR" : topic.pillar === "remote" ? "REMOTE GLOBAL" : "SIMULASI KARIR",
    hookBanner: topic.label.slice(0, 24).toUpperCase(),
    hookLine1: "KENAPA BANYAK KANDIDAT",
    hookLine2: "MENTOK DI TAHAP AWAL?",
    leftLabel: "ARIF",
    rightLabel: "NADIA",
    leftSub: "Asal Sebar CV",
    rightSub: "Strategi 20/80",
    leftBadge: "0 BALASAN",
    rightBadge: "2 INTERVIEW",
    leftPills: ["ghosting", "ditolak", "burnout", "stuck"],
    rightPills: ["CV ATS rapi", "bukti angka", "latihan suara"],
    trackSteps: ["APPLY", "SCREENING", "INTERVIEW"],
    chapters: ["1  MINGGU KE-1", "2  BULAN KE-1", "3  HASIL AKHIR"],
    quoteBubble: "Budgetnya belum bisa segitu dulu, ya.",
    docTitle: "OFFERING LETTER",
    statusPill: "PENDING",
    signLabel: "Tanda Tangan Persetujuan HRD",
    criticLeft: "Gitu doang ngeluh?",
    criticRight: "Bersyukur masih kerja!",
    scaleLeft: "GAJI",
    scaleRight: "BEBAN 3X",
    chaosNotes: ["APPLY?", "GHOST", "0 REPLY", "STUCK", "SPAM"],
    funnelStats: [
      { lbl: "MASUK", val: "100%", col: "#F4F1EA" },
      { lbl: "TERSARING", val: "SISTEM", col: "#E07A5B" },
      { lbl: "LOLOS", val: "SHORTLIST", col: "#6ED39A" },
    ],
    rows: [
      { title: "CV lolos ATS", sub: "Cek skor %", ok: true },
      { title: "Bukti & KPI", sub: "NYANGKUT!", ok: true },
      { title: "Akses Ordal", sub: "1 KOLOM", ok: false },
    ],
    pedLabels: ["CV ATS", "BUKTI", "ORDAL"],
    stampLabel: "AUTO-SKIP",
    endQuestion: `Kamu masih pakai cara lama<br/>atau mau naik ke <span style="color:#6ED39A">metode 20/80</span>?`,
    ttsLines: [
      { speaker: "PakHendra", text: "Si-vi kamu bagus, tapi gagal bahkan sebelum dibaca manusia." },
      { speaker: "Narator", text: "Dua orang dengan usaha sama berat bisa dapat hasil yang jauh beda." },
      { speaker: "Narator", text: "Yang satu sebar seratus lamaran acak sampai tenaganya habis." },
      { speaker: "Narator", text: "Yang satu rapikan si-vi a-te-es, siapkan bukti nyata, dan latihan inter-vyu." },
      { speaker: "PakHendra", text: "Bukan soal siapa paling sibuk, tapi siapa yang paling terarah." },
    ],
    captionLines: 'Pernah apply berkali-kali tapi sepi?\n\nKadang masalahnya bukan di kemampuanmu, tapi format dan strategi lamarnya.\n\nKalau mau cek kesiapan CV dan strategi 20/80 langsung di https://careerclarity-app.vercel.app/ (atau komen "AI" biar link masuk ke DM), silakan dicoba ya.\n\n#catatancompany #tipskarir #carikerja #talentup',
  };
}

async function generateStoryboard(topic, engine, trends) {
  if (NO_TTS) return getMockScript(topic, engine);
  const trendNote = trends.length > 0
    ? `TREN HARI INI (jadikan konteks ringan kalau relevan):\n${trends.map((t, i) => `${i + 1}. ${t}`).join("\n")}`
    : "Gunakan situasi dunia kerja Indonesia yang nyata dan relatable.";

  const offerNote = topic.pillar === "hr_b2b"
    ? 'Di akhir CAPTION saja (bukan di tengah cerita!), ajak pembaca komen "AI" atau cek langsung https://careerclarity-app.vercel.app/ (dan link di bio untuk solusi HR/Training Talent Up).'
    : 'Di akhir CAPTION saja (bukan di tengah cerita!), WAJIB sertakan link langsung https://careerclarity-app.vercel.app/ (jangan cuma bilang "CareerCoach AI" saja agar tidak nyasar ke produk lain) plus ajakan komen "AI" untuk dapat link di DM.';

  const prompt = `Kamu adalah creative director Instagram Reels @catatancompany (Talent Up).

PILAR: ${topic.pillar.toUpperCase()} (target mix 55% lokal / 25% remote & visa / 20% HR B2B)
TOPIK: ${topic.label}
FOKUS SOLUSI: ${topic.focus}
VISUAL ENGINE: ${engine}
${trendNote}
CTA: ${offerNote}

ATURAN KETAT:
- DILARANG mengarang angka persen survei atau testimoni palsu. Pakai label simulasi/ilustrasi bila menyebut jumlah CV.
- DILARANG pakai em-dash (—), en-dash (–), atau pembuka klise "Sering heran..." / "Pernah merasa...".
- DILARANG hard-sell di tengah naskah video. Fokus 100% cerita, kontras tajam, dan insight praktis.
- Tulis ttsLines 6-8 kalimat pendek (durasi baca ~20-26 detik), bahasa Indonesia urban luwes.

Kembalikan HANYA JSON valid:
{
  "kicker": "2 kata kapital (cth: REALITA HR / SIMULASI KARIR / REMOTE GLOBAL)",
  "hookBanner": "2-4 kata tajam kapital (maks 24 char)",
  "hookLine1": "baris 1 judul (maks 24 char)",
  "hookLine2": "baris 2 judul sorotan (maks 24 char)",
  "leftLabel": "1 kata nama/sisi kiri (maks 10 char)",
  "rightLabel": "1 kata nama/sisi kanan (maks 10 char)",
  "leftSub": "maks 20 char",
  "rightSub": "maks 20 char",
  "leftBadge": "maks 12 char (cth: 0 BALASAN)",
  "rightBadge": "maks 12 char (cth: 2 INTERVIEW)",
  "leftPills": ["masalah 1", "masalah 2", "masalah 3", "masalah 4"],
  "rightPills": ["solusi 1", "solusi 2", "solusi 3"],
  "trackSteps": ["TAHAP 1", "TAHAP 2", "LOLOS"],
  "chapters": ["1  FASE AWAL", "2  TITIK BALIK", "3  HASIL"],
  "quoteBubble": "1 kalimat dialog tajam (maks 50 char)",
  "docTitle": "judul dokumen (maks 20 char)",
  "statusPill": "1 kata status (PENDING/SKIP/STUCK)",
  "signLabel": "label tanda tangan (maks 32 char)",
  "criticLeft": "komentar miring 1 (maks 24 char)",
  "criticRight": "komentar miring 2 (maks 24 char)",
  "scaleLeft": "label ringan (maks 10 char)",
  "scaleRight": "label berat (maks 12 char)",
  "chaosNotes": ["KATA1", "KATA2", "KATA3", "KATA4", "KATA5"],
  "funnelStats": [
    { "lbl": "MASUK", "val": "100%", "col": "#F4F1EA" },
    { "lbl": "TERSARING", "val": "SISTEM", "col": "#E07A5B" },
    { "lbl": "SHORTLIST", "val": "LOLOS", "col": "#6ED39A" }
  ],
  "rows": [
    { "title": "Poin 1 (maks 20 char)", "sub": "maks 12 char", "ok": true },
    { "title": "Poin 2 (maks 20 char)", "sub": "maks 12 char", "ok": true },
    { "title": "Poin 3 (maks 20 char)", "sub": "maks 12 char", "ok": false }
  ],
  "pedLabels": ["POIN 1", "POIN 2", "POIN 3"],
  "stampLabel": "maks 12 char kapital",
  "endQuestion": "pertanyaan singkat 2 baris pemancing diskusi",
  "ttsLines": [
    { "speaker": "PakHendra", "text": "Hook tajam 6-11 kata." },
    { "speaker": "Narator", "text": "Konteks singkat." },
    { "speaker": "Narator", "text": "Konflik/masalah." },
    { "speaker": "Narator", "text": "Titik balik/solusi nyata." },
    { "speaker": "Narator", "text": "1 langkah praktis." },
    { "speaker": "PakHendra", "text": "Kalimat penutup hangat berkesan." }
  ],
  "captionLines": "3 paragraf pendek Bahasa Indonesia natural dipisah \\n\\n, tanpa em-dash, tanpa markdown bold/italic, akhiri ajakan komen \"AI\"."
}`.trim();

  let script = await callGeminiJson(prompt);
  if (!Array.isArray(script?.ttsLines) || script.ttsLines.length < 4) {
    script = await callGeminiJson(prompt + "\n\nWAJIB: ttsLines berisi minimal 6 kalimat!");
  }
  script.engine = engine;
  script.kicker = sanitizeNoDash(script.kicker || "CATATAN COMPANY").toUpperCase();
  script.hookBanner = sanitizeNoDash(script.hookBanner || topic.label).toUpperCase();
  script.captionLines = sanitizeCaption(script.captionLines || 'Cek langsung https://careerclarity-app.vercel.app/ atau komen "AI" biar link masuk ke DM ya!');
  if (!/careerclarity-app\.vercel\.app/i.test(script.captionLines)) {
    script.captionLines += '\n\nAkses langsung: https://careerclarity-app.vercel.app/';
  }
  return script;
}

function findBrowser() {
  const candidates = [
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  ];
  for (const c of candidates) if (fs.existsSync(c)) return c;
  throw new Error("Chrome/Chromium tidak ditemukan.");
}

function getFreePort() {
  return new Promise((res, rej) => {
    const s = net.createServer();
    s.listen(0, "127.0.0.1", () => {
      const a = s.address();
      s.close(() => res(a.port));
    });
    s.on("error", rej);
  });
}

async function waitForJson(url) {
  const st = Date.now();
  while (Date.now() - st < 15000) {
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
    const errs = [];
    ws.addEventListener("open", () =>
      resolve({
        errs,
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
      const m = JSON.parse(String(ev.data));
      if (m.id && pending.has(m.id)) {
        const p = pending.get(m.id);
        pending.delete(m.id);
        m.error ? p.rej(new Error(m.error.message)) : p.res(m.result);
      } else if (m.method === "Runtime.exceptionThrown") {
        errs.push(m.params?.exceptionDetails?.text || "JS exception");
      }
    });
    ws.addEventListener("error", reject);
  });
}

async function renderScene(htmlPath, framesDir, duration, fps, is3d, probePrefix) {
  fs.mkdirSync(framesDir, { recursive: true });
  const browser = findBrowser();
  const port = await getFreePort();
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), "cc-reels-"));
  const flags = [
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${userData}`,
    "--headless=new",
    "--no-sandbox",
    "--disable-dev-shm-usage",
    "--hide-scrollbars",
    "--allow-file-access-from-files",
    "--window-size=1080,1920",
  ];
  if (is3d) {
    flags.push("--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist");
  } else {
    flags.push("--disable-gpu");
  }
  flags.push("about:blank");

  const proc = spawn(browser, flags, { stdio: "ignore" });
  try {
    const targets = await waitForJson(`http://127.0.0.1:${port}/json/list`);
    const page = targets.find((t) => t.type === "page") ?? targets[0];
    const cdp = await cdpClient(page.webSocketDebuggerUrl);
    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1080, height: 1920, deviceScaleFactor: 1, mobile: false });
    await cdp.send("Page.navigate", { url: pathToFileURL(htmlPath).href });
    await new Promise((r) => setTimeout(r, is3d ? 1400 : 700));

    if (PROBE_ONLY) {
      const times = [Number((duration * 0.62).toFixed(2)), Number((duration * 0.94).toFixed(2))];
      for (const [idx, t] of times.entries()) {
        await cdp.send("Runtime.evaluate", { expression: `window.__setTime(${t})` });
        await new Promise((r) => setTimeout(r, 80));
        const shot = await cdp.send("Page.captureScreenshot", { format: "jpeg", quality: 86 });
        const outFile = path.join(OUT_DIR || framesDir, `${probePrefix}_${idx === 0 ? "mid" : "end"}.jpg`);
        fs.writeFileSync(outFile, Buffer.from(shot.data, "base64"));
        console.log(`PROBE_OK: ${outFile}`);
      }
      if (cdp.errs.length) console.warn("JS_ERRORS:", cdp.errs);
      cdp.close();
      return;
    }

    const total = Math.round(duration * fps);
    for (let i = 0; i < total; i++) {
      await cdp.send("Runtime.evaluate", { expression: `window.__setTime(${(i / fps).toFixed(4)})` });
      const shot = await cdp.send("Page.captureScreenshot", { format: "jpeg", quality: 86 });
      fs.writeFileSync(path.join(framesDir, `f_${String(i).padStart(5, "0")}.jpg`), Buffer.from(shot.data, "base64"));
      if (i % 120 === 0 || i === total - 1) console.log(`Frame ${i + 1}/${total}`);
    }
    if (cdp.errs.length) console.warn("JS_ERRORS:", cdp.errs);
    cdp.close();
  } finally {
    try { proc.kill("SIGKILL"); } catch {}
    try { fs.rmSync(userData, { recursive: true, force: true }); } catch {}
  }
}

async function main() {
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "cc-reels-job-"));
  try {
    const slotIdx = Math.floor(Date.now() / (12 * 3600 * 1000)) % PILLAR_PLAN.length;
    const topic = PILLAR_PLAN[slotIdx];
    const engine = ALL_ENGINES.includes(ENGINE_OVERRIDE) ? ENGINE_OVERRIDE : topic.engine;
    const is3d = engine === "diorama_3d";
    const fps = is3d ? 24 : 30;

    console.log(`Pillar: ${topic.pillar} | Topic: ${topic.key} | Engine: ${engine} | FPS: ${fps}`);
    const trends = NO_TTS ? [] : await fetchCareerTrends(topic.pillar);
    const script = await generateStoryboard(topic, engine, trends);

    const voWav = path.join(workDir, "vo.wav");
    const speechDuration = NO_TTS ? 16.0 : await generateGeminiTts(script, voWav, GEMINI_API_KEY);
    const endCardPad = 2.4;
    const totalDuration = Number((speechDuration + endCardPad).toFixed(2));
    const words = buildWordsTimeline(script, speechDuration);

    const pubAssets = path.join(process.cwd(), "public", "catatancompany");
    const toDataUrl = (file) => {
      const p = path.join(pubAssets, file);
      return fs.existsSync(p) ? `data:image/png;base64,${fs.readFileSync(p).toString("base64")}` : "";
    };
    const assets = {
      avatar: toDataUrl("avatar.png"),
      logoInline: toDataUrl("logo-inline.png"),
      threeUrl: pathToFileURL(path.join(__dirname, "vendor", "three.min.js")).href,
    };

    const htmlPath = path.join(workDir, "scene.html");
    fs.writeFileSync(htmlPath, buildEngineHtml(engine, script, words, totalDuration, speechDuration, assets), "utf8");

    const framesDir = path.join(workDir, "frames");
    await renderScene(htmlPath, framesDir, totalDuration, fps, is3d, `probe_${engine}`);
    if (PROBE_ONLY) return;

    const { bgmPath, popPath, whooshPath, subPath, dingPath } = generateBgmAndSfx(workDir, totalDuration, engine);
    const outMp4 = path.join(workDir, "out.mp4");

    const p1 = Math.round(speechDuration * 0.14 * 1000);
    const p2 = Math.round(speechDuration * 0.36 * 1000);
    const p3 = Math.round(speechDuration * 0.56 * 1000);
    const subMs = Math.round(speechDuration * 0.24 * 1000);
    const endMs = Math.round(speechDuration * 1000);

    const ffArgs = ["-y", "-hide_banner", "-loglevel", "error", "-framerate", String(fps), "-i", path.join(framesDir, "f_%05d.jpg")];
    if (NO_TTS) {
      ffArgs.push(
        "-i", bgmPath, "-i", whooshPath, "-i", popPath, "-i", subPath, "-i", dingPath,
        "-filter_complex",
        `[1:a]volume=0.85[bgm];[2:a]volume=0.32,adelay=100|100[w1];[3:a]volume=0.32,adelay=${p1}|${p1}[s1];` +
        `[3:a]volume=0.32,adelay=${p2}|${p2}[s2];[4:a]volume=0.35,adelay=${subMs}|${subMs}[sb];` +
        `[5:a]volume=0.45,adelay=${endMs}|${endMs}[dg];[bgm][w1][s1][s2][sb][dg]amix=inputs=6:normalize=0:duration=first[aout]`,
        "-map", "0:v", "-map", "[aout]"
      );
    } else {
      ffArgs.push(
        "-i", voWav, "-i", bgmPath, "-i", whooshPath, "-i", popPath, "-i", subPath, "-i", dingPath,
        "-filter_complex",
        `[1:a]volume=1.18,apad=pad_dur=${endCardPad.toFixed(1)}[vo];[2:a]volume=0.22[bgm];` +
        `[3:a]volume=0.26,adelay=100|100[w1];[4:a]volume=0.28,adelay=${p1}|${p1}[s1];` +
        `[4:a]volume=0.28,adelay=${p2}|${p2}[s2];[4:a]volume=0.28,adelay=${p3}|${p3}[s3];` +
        `[5:a]volume=0.30,adelay=${subMs}|${subMs}[sb];[6:a]volume=0.44,adelay=${endMs}|${endMs}[dg];` +
        `[vo][bgm][w1][s1][s2][s3][sb][dg]amix=inputs=8:normalize=0:duration=first[aout]`,
        "-map", "0:v", "-map", "[aout]"
      );
    }
    ffArgs.push(
      "-t", totalDuration.toFixed(2),
      "-c:v", "libx264", "-preset", "medium", "-crf", "22", "-pix_fmt", "yuv420p",
      "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", outMp4
    );
    execFileSync("ffmpeg", ffArgs);

    console.log(`Rendered MP4: ${(fs.statSync(outMp4).size / 1024 / 1024).toFixed(2)} MB (${totalDuration}s @ ${fps}fps)`);
    if (OUT_DIR) {
      fs.mkdirSync(OUT_DIR, { recursive: true });
      const dst = path.join(OUT_DIR, `cc_${engine}.mp4`);
      fs.copyFileSync(outMp4, dst);
      console.log(`SAVED_MP4: ${dst}`);
    }
    if (DRY_RUN) {
      console.log("DRY_RUN=1, skip upload & publish.");
      return;
    }

    const upRes = await fetch(`${APP_URL}/api/cron/catatancompany-reels-upload-url`, {
      method: "POST",
      headers: { Authorization: `Bearer ${CRON_SECRET}`, "Content-Type": "application/json" },
      body: JSON.stringify({ fileName: `cc-reels-${Date.now()}.mp4` }),
    });
    const upData = await upRes.json();
    if (!upRes.ok || !upData.uploadUrl) throw new Error(`Gagal signed URL: ${JSON.stringify(upData)}`);

    const putRes = await fetch(upData.uploadUrl, {
      method: "PUT",
      headers: { "Content-Type": "video/mp4" },
      body: fs.readFileSync(outMp4),
    });
    if (!putRes.ok) throw new Error(`Upload MP4 gagal: HTTP ${putRes.status}`);

    const tags = topic.pillar === "remote"
      ? "#catatancompany #remotejob #kerjaluarnegeri #tipskarir #talentup"
      : topic.pillar === "hr_b2b"
      ? "#catatancompany #hrindonesia #leadership #corporatetraining #talentup"
      : "#catatancompany #tipskarir #carikerja #interviewkerja #talentup";

    const pubRes = await fetch(`${APP_URL}/api/cron/catatancompany-reels-publish`, {
      method: "POST",
      headers: { Authorization: `Bearer ${CRON_SECRET}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        videoUrl: upData.publicUrl,
        r2Key: upData.r2Key,
        caption: `${script.captionLines}\n\n${tags}`,
        hookTitle: `[${engine}/${topic.pillar}] ${script.hookBanner}`,
        segment: topic.key,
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
