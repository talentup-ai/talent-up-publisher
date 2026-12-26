#!/usr/bin/env node
/**
 * Zero-Token Public Valid Job Finder for @catatancompany (100% Linux/Cloud, Zero-VPS)
 * Adapted (read-only audit) from TalentApplyApp public ATS watchlist & validation logic.
 * - Zero personal data, zero Windows paths, zero extra npm deps (Node 22 built-in fetch).
 * - Scans public ATS JSON APIs (Greenhouse, Lever, Ashby, Workable) + LinkedIn guest search (Indonesia).
 * - Filters Indonesia-eligible (onsite/hybrid ID or remote open to ID/APAC/Worldwide), anti-scam, active URL check.
 * - Outputs JSON dry-run OR syncs validated candidates + same-industry backups to Supabase via API.
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const WATCHLIST_PATH = path.join(__dirname, "watchlist.json");

const LINKEDIN_SEARCH_URL =
  "https://www.linkedin.com/jobs-guest/jobs/api/seeMoreJobPostings/search";

const CLOSED_PHRASES = [
  "no longer accepting applications",
  "this job is no longer available",
  "job has expired",
  "position has been filled",
  "posting has been closed",
  "this position is closed",
  "this job is closed",
  "job not found",
  "page not found",
  "lowongan sudah ditutup",
  "lowongan telah berakhir",
  "pendaftaran sudah ditutup",
  "tidak lagi menerima lamaran",
];

const SCAM_PATTERNS = [
  /\bbiaya\s+(?:registrasi|pendaftaran|pelatihan|admin|tes|seragam)\b/i,
  /\buang\s+(?:seragam|jaminan|pendaftaran)\b/i,
  /\bbayar\s+(?:di\s+awal|registrasi|dp)\b/i,
  /\btransfer\s+(?:biaya|uang|deposit)\b/i,
  /\bdeposit\s+awal\b/i,
  /\b(?:mlm|multi[\s-]?level\s+marketing|money\s+game|ponzi|arisan\s+berantai)\b/i,
  /\bkomisi\s+murni\b/i,
  /\brekrut\s+member\b/i,
  /\bregistration\s+fee\b/i,
  /\bpay\s+(?:a\s+)?(?:fee|deposit)\s+to\s+apply\b/i,
];

const COUNTRY_LOCK_RE =
  /\b(united\s+states|u\.s\.a?\.?|usa|canada|north\s+america|latin\s+america|latam|americas|amer|emea|europe|nordics|uk|united\s+kingdom|london|ireland|dublin|netherlands|amsterdam|germany|berlin|munich|france|paris|poland|warsaw|spain|madrid|portugal|lisbon|sweden|stockholm|switzerland|zurich|italy|belgium|austria|czech|prague|denmark|finland|norway|australia|sydney|melbourne|new\s+zealand|brazil|mexico|colombia|argentina|chile|peru|india|bangalore|bengaluru|mumbai|delhi|japan|tokyo|south\s+korea|korea|seoul|china|beijing|shanghai|taiwan|hong\s+kong|singapore|malaysia|philippines|vietnam|thailand|israel|south\s+africa|nigeria|kenya|egypt|uae|dubai|new\s+york|san\s+francisco|seattle|austin|chicago|boston|los\s+angeles|toronto|vancouver)\b/i;

const TITLE_REGION_LOCK_RE =
  /(?:,|\(|-|\/|\bin\b)\s*(?:europe|emea|latam|north\s+america|americas|amer|us|usa|u\.s\.|uk|united\s+kingdom|canada|germany|france|spain|portugal|poland|netherlands|ireland|sweden|italy|australia|new\s+zealand|india|japan|south\s+korea|korea|china|taiwan|brazil|mexico|singapore|philippines|vietnam|malaysia|thailand|israel|london|berlin|paris|dublin|tokyo|seoul|nyc|sf)\b/i;

const HARD_LOCK_RE =
  /\b(us\s+only|usa\s+only|united\s+states\s+only|eu\s+only|emea\s+only|uk\s+only|canada\s+only|americas\s+only|latam\s+only|north\s+america\s+only|australia\s+only|india\s+only|must\s+(?:reside|be\s+located|live)\s+in\s+(?:the\s+)?(?:us|usa|uk|canada|eu|europe|emea|germany|france|spain|brazil|india|japan|korea|australia))\b/i;

const GLOBAL_ID_SCOPE_RE =
  /\b(worldwide|anywhere|apac|asia[\s-]pacific|southeast\s+asia|\bsea\b|indonesia|jakarta|bandung|surabaya|yogyakarta|bali|medan|semarang|global|all\s+regions)\b/i;

export function stripHtml(html = "") {
  return String(html || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function buildDedupKey(company = "", title = "", applyTarget = "") {
  const norm = `${company}|${title}|${applyTarget}`
    .toLowerCase()
    .replace(/https?:\/\/(www\.)?/g, "")
    .replace(/\?.*$/, "")
    .replace(/[^a-z0-9|]/g, "")
    .trim();
  return crypto.createHash("sha256").update(norm).digest("hex").slice(0, 24);
}

export function detectWorkMode(location = "", explicitMode = "", description = "") {
  const hay = `${location} ${explicitMode} ${description.slice(0, 600)}`.toLowerCase();
  if (/\bhybrid\b|\bhibrida\b/.test(hay)) return "hybrid";
  if (
    explicitMode === "remote" ||
    /\b(remote|wfh|work\s+from\s+(?:home|anywhere)|fully\s+remote|100%\s*remote|anywhere|worldwide)\b/.test(
      `${location} ${explicitMode}`.toLowerCase()
    )
  ) {
    return "remote";
  }
  return "onsite";
}

export function detectSeniority(title = "") {
  const t = String(title || "").toLowerCase();
  if (/\b(vp|vice\s+president|director|head\s+of|chief|c-level|principal)\b/.test(t)) return "Senior / Lead";
  if (/\b(manager|lead|staff|senior|sr\.?|specialist\s+iii|architect)\b/.test(t)) return "Experienced";
  if (/\b(junior|jr\.?|associate|entry|fresh\s+grad|graduate|trainee|management\s+trainee|coordinator|assistant|admin|intern)\b/.test(t)) {
    return "Entry-Level";
  }
  return "Mid / Experienced";
}

export function classifyIndustry(company = "", title = "", fallbackIndustry = "") {
  if (fallbackIndustry) return fallbackIndustry;
  const hay = `${company} ${title}`.toLowerCase();
  if (/\b(bank|fintech|finance|insurance|asuransi|payment|kredivo|ovo|gopay|dana|xendit|bibit|ajaib|accounting)\b/.test(hay)) {
    return "Keuangan & Fintech";
  }
  if (/\b(hr|people|talent|recruit|payroll|deel|oyster|remote\.com|learning|training)\b/.test(hay)) {
    return "HR Tech & Remote EOR";
  }
  if (/\b(ecommerce|e-commerce|marketplace|retail|tokopedia|shopee|blibli|lazada|fmcg|consumer|unilever|indofood|wings|mayora)\b/.test(hay)) {
    return "E-Commerce & FMCG";
  }
  if (/\b(logistics|logistik|supply\s+chain|shipping|freight|jne|sicepat|anteraja|cargo)\b/.test(hay)) {
    return "Logistik & Supply Chain";
  }
  if (/\b(health|hospital|pharma|med|clinic|bio|halodoc|alodokter)\b/.test(hay)) {
    return "Kesehatan & MedTech";
  }
  if (/\b(edu|edtech|school|university|ruangguru|zenius|kampus)\b/.test(hay)) {
    return "Edukasi & EdTech";
  }
  if (/\b(media|creative|agency|content|marketing|brand|pr|design)\b/.test(hay)) {
    return "Media & Kreatif";
  }
  if (/\b(tech|cloud|software|saas|ai|data|digital|app|platform|telco|telkom|indosat|xl)\b/.test(hay)) {
    return "Teknologi & Cloud";
  }
  return "Korporasi & Bisnis";
}

export function isIndonesiaEligible(job, remoteKeywords = []) {
  const title = String(job.title || "").trim();
  const loc = String(job.location || "").trim();
  const mode = String(job.work_mode || "").toLowerCase();
  const desc = String(job.description || "").slice(0, 1400);
  const hay = `${loc} ${mode}`.toLowerCase();
  const descLow = desc.toLowerCase();

  // Direct Indonesia onsite/hybrid/remote
  if (/\b(indonesia|jakarta|bandung|surabaya|yogyakarta|jogja|bali|denpasar|medan|semarang|tangerang|bekasi|depok|bogor|malang|makassar|batam)\b/i.test(loc)) {
    return true;
  }

  // Reject explicit non-Indonesia region tags in title (e.g. "CSM, Europe", "Marketing, South Korea")
  if (TITLE_REGION_LOCK_RE.test(title) && !/\b(indonesia|apac|southeast\s+asia|worldwide|global)\b/i.test(title)) {
    return false;
  }

  // Reject hard country-locked restrictions unless Indonesia/APAC/Worldwide explicitly stated
  if (HARD_LOCK_RE.test(hay) && !/\b(indonesia|apac|asia[\s-]pacific|southeast\s+asia|worldwide|anywhere|global)\b/i.test(hay)) {
    return false;
  }
  if (HARD_LOCK_RE.test(descLow) && !/\b(indonesia|apac|southeast\s+asia|worldwide)\b/i.test(descLow)) {
    return false;
  }

  const hasGlobalOrId = GLOBAL_ID_SCOPE_RE.test(hay) || /^remote$/i.test(loc);
  const hasCountryLock = COUNTRY_LOCK_RE.test(hay);
  if (hasCountryLock && !GLOBAL_ID_SCOPE_RE.test(hay)) return false;

  // Reject non-remote office-only roles outside Indonesia
  if (mode !== "remote" && !hasGlobalOrId) return false;

  // Require an explicit clean remote/global/APAC/Indonesia signal
  const kws = remoteKeywords.length
    ? remoteKeywords
    : ["remote", "worldwide", "anywhere", "apac", "asia", "indonesia", "global"];
  if (hasGlobalOrId) return true;
  return mode === "remote" && kws.some((k) => hay.includes(k.toLowerCase())) && !hasCountryLock;
}

export function isScamOrLowQuality(job, excludedTitlePatterns = []) {
  const title = String(job.title || "");
  const desc = String(job.description || "");
  const hay = `${title}\n${desc}`;

  if (title.trim().length < 3 || !String(job.company || "").trim()) {
    return { blocked: true, reason: "Judul/perusahaan kosong" };
  }
  for (const pat of excludedTitlePatterns) {
    if (new RegExp(pat, "i").test(title)) {
      return { blocked: true, reason: `Judul dikecualikan: ${pat}` };
    }
  }
  for (const re of SCAM_PATTERNS) {
    if (re.test(hay)) {
      return { blocked: true, reason: `Terdeteksi pola scam: ${re.source}` };
    }
  }
  // Check explicit IDR salary floor (< Rp 2.500.000/month)
  const salMatch = hay.match(/(?:rp|idr)\.?\s*([0-9][0-9.,]{5,})/i);
  if (salMatch) {
    const num = Number(salMatch[1].replace(/[.,]/g, ""));
    if (Number.isFinite(num) && num >= 500000 && num < 2500000 && !/\b(intern|magang|part[\s-]?time|freelance|per\s*jam|hourly)\b/i.test(title)) {
      return { blocked: true, reason: `Gaji IDR terlalu rendah (${num})` };
    }
  }
  // Reject postings older than 120 days (stale evergreen placeholders)
  if (job.posted_date) {
    const ageMs = Date.now() - new Date(job.posted_date).getTime();
    if (Number.isFinite(ageMs) && ageMs > 120 * 86400 * 1000) {
      return { blocked: true, reason: `Lowongan terlalu lama (${job.posted_date})` };
    }
  }
  // Reject postings that clearly indicate already closed in description
  const dLow = desc.toLowerCase();
  for (const phrase of CLOSED_PHRASES) {
    if (dLow.includes(phrase)) {
      return { blocked: true, reason: `Deskripsi memuat status tutup: "${phrase}"` };
    }
  }
  return { blocked: false };
}

export function extractApplyEmail(description = "") {
  const m = String(description || "").match(
    /\b([a-z0-9._%+-]*(?:career|careers|hr|hrd|recruit|recruitment|jobs?|talent|hiring|apply|people)[a-z0-9._%+-]*@[a-z0-9.-]+\.[a-z]{2,})\b/i
  );
  if (!m) return null;
  const email = m[1].toLowerCase();
  // Avoid generic noreply/example emails
  if (/(noreply|no-reply|example\.com|test\.com|sentry\.io|privacy@|legal@|security@)/i.test(email)) {
    return null;
  }
  return email;
}

export async function verifyUrlActive(url) {
  const raw = String(url || "").trim();
  if (!raw || !/^https?:\/\//i.test(raw)) {
    return { valid: false, reason: "URL tidak valid / kosong" };
  }
  try {
    const res = await fetch(raw, {
      method: "GET",
      redirect: "follow",
      headers: {
        "User-Agent":
          "Mozilla/5.0 (compatible; CatatanCompanyJobValidator/1.0; +https://nugrohoamdalportfolio.dpdns.org)",
        Accept: "text/html,application/json;q=0.9,*/*;q=0.8",
      },
      signal: AbortSignal.timeout(10000),
    });

    if (res.status === 404 || res.status === 410 || res.status >= 500) {
      return { valid: false, status: res.status, reason: `HTTP ${res.status}` };
    }
    const finalUrl = res.url || raw;
    if (/\/(404|not-found|expired|closed)(\/|$|\?)/i.test(finalUrl)) {
      return { valid: false, status: res.status, reason: `Redirect ke halaman tutup/404 (${finalUrl})` };
    }
    // Check partial body for closed phrases (some ATS return 200 with closed text)
    const contentType = res.headers.get("content-type") || "";
    if (contentType.includes("text/html")) {
      const text = (await res.text()).slice(0, 60000).toLowerCase();
      for (const phrase of CLOSED_PHRASES) {
        if (text.includes(phrase)) {
          return { valid: false, status: res.status, reason: `Halaman memuat "${phrase}"` };
        }
      }
    }
    // 403/429 on LinkedIn/anti-bot does not automatically mean expired if it came from live search;
    // still flag cleanly for caller awareness.
    if (res.status === 403 || res.status === 429) {
      return { valid: true, status: res.status, warning: `Anti-bot HTTP ${res.status} (URL aktif di sumber)` };
    }
    return { valid: res.ok, status: res.status, finalUrl };
  } catch (err) {
    return { valid: false, reason: err instanceof Error ? err.message : String(err) };
  }
}

export async function fetchGreenhouseBoard(board) {
  const url = `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(board.token)}/jobs?content=true`;
  const res = await fetch(url, { signal: AbortSignal.timeout(12000) });
  if (!res.ok) throw new Error(`Greenhouse ${board.token} HTTP ${res.status}`);
  const data = await res.json();
  return (data.jobs || []).map((j) => ({
    title: j.title || "",
    company: board.company,
    industry: board.industry || "",
    location: j.location?.name || "Remote",
    work_mode: detectWorkMode(j.location?.name || "", "", stripHtml(j.content || "")),
    apply_url: j.absolute_url || "",
    posted_date: j.updated_at ? String(j.updated_at).slice(0, 10) : null,
    description: stripHtml(j.content || ""),
    source_ats: "greenhouse",
  }));
}

export async function fetchLeverBoard(board) {
  const url = `https://api.lever.co/v0/postings/${encodeURIComponent(board.token)}?mode=json`;
  const res = await fetch(url, { signal: AbortSignal.timeout(12000) });
  if (!res.ok) throw new Error(`Lever ${board.token} HTTP ${res.status}`);
  const data = await res.json();
  return (Array.isArray(data) ? data : []).map((j) => ({
    title: j.text || "",
    company: board.company,
    industry: board.industry || "",
    location: j.categories?.location || (j.workplaceType === "remote" ? "Remote" : "Unspecified"),
    work_mode: j.workplaceType === "remote" ? "remote" : detectWorkMode(j.categories?.location || "", j.workplaceType || "", ""),
    apply_url: j.hostedUrl || "",
    posted_date: j.createdAt ? new Date(j.createdAt).toISOString().slice(0, 10) : null,
    description: stripHtml(j.descriptionPlain || j.description || ""),
    source_ats: "lever",
  }));
}

export async function fetchAshbyBoard(board) {
  const url = `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(board.token)}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(12000) });
  if (!res.ok) throw new Error(`Ashby ${board.token} HTTP ${res.status}`);
  const data = await res.json();
  return (data.jobs || []).map((j) => ({
    title: j.title || "",
    company: board.company,
    industry: board.industry || "",
    location: j.location || (j.isRemote ? "Remote" : "Unspecified"),
    work_mode: j.isRemote ? "remote" : detectWorkMode(j.location || "", "", ""),
    apply_url: j.jobUrl || j.applyUrl || "",
    posted_date: j.publishedAt ? String(j.publishedAt).slice(0, 10) : null,
    description: stripHtml(j.descriptionPlain || j.descriptionHtml || ""),
    source_ats: "ashby",
  }));
}

export async function fetchWorkableBoard(board) {
  const url = `https://apply.workable.com/api/v1/widget/accounts/${encodeURIComponent(board.token)}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(12000) });
  if (!res.ok) throw new Error(`Workable ${board.token} HTTP ${res.status}`);
  const data = await res.json();
  return (data.jobs || []).map((j) => ({
    title: j.title || "",
    company: board.company,
    industry: board.industry || "",
    location: [j.city, j.country].filter(Boolean).join(", ") || (j.telecommuting ? "Remote" : "Unspecified"),
    work_mode: j.telecommuting ? "remote" : detectWorkMode(j.city || "", "", ""),
    apply_url: j.url || "",
    posted_date: j.published_on ? String(j.published_on).slice(0, 10) : null,
    description: stripHtml(j.description || ""),
    source_ats: "workable",
  }));
}

async function fetchLinkedinIndonesia(query, limit = 5, ageDays = 10) {
  const p = new URLSearchParams({
    keywords: query,
    location: "Indonesia",
    f_TPR: `r${ageDays * 86400}`,
  });
  const res = await fetch(`${LINKEDIN_SEARCH_URL}?${p.toString()}`, {
    headers: {
      "User-Agent": "Mozilla/5.0 (compatible; CatatanCompanyJobFinder/1.0)",
      Accept: "text/html,application/xhtml+xml",
      "X-Requested-With": "XMLHttpRequest",
    },
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) throw new Error(`LinkedIn guest HTTP ${res.status}`);
  const html = await res.text();
  const chunks = html.split(/data-entity-urn="urn:li:jobPosting:/).slice(1);
  const out = [];
  for (const chunk of chunks) {
    if (out.length >= limit) break;
    const id = chunk.match(/^(\d+)/)?.[1];
    const title = stripHtml(chunk.match(/class="base-search-card__title"[^>]*>([\s\S]*?)<\/h3>/i)?.[1] || "");
    const company = stripHtml(chunk.match(/class="base-search-card__subtitle"[^>]*>([\s\S]*?)<\/h4>/i)?.[1] || "");
    const location = stripHtml(chunk.match(/class="job-search-card__location"[^>]*>([\s\S]*?)<\/span>/i)?.[1] || "Indonesia");
    const dt = chunk.match(/class="job-search-card__listdate[^"]*"[^>]*datetime="([^"]+)"/i)?.[1] || null;
    if (!id || !title || !company) continue;
    out.push({
      title,
      company,
      industry: "",
      location,
      work_mode: detectWorkMode(location, "", title),
      apply_url: `https://www.linkedin.com/jobs/view/${id}`,
      posted_date: dt ? dt.slice(0, 10) : null,
      description: `${title} di ${company} (${location})`,
      source_ats: "linkedin_guest",
    });
  }
  return out;
}

async function fetchBoard(board) {
  const ats = String(board.ats || "").toLowerCase();
  if (ats === "greenhouse") return fetchGreenhouseBoard(board);
  if (ats === "lever") return fetchLeverBoard(board);
  if (ats === "ashby") return fetchAshbyBoard(board);
  if (ats === "workable") return fetchWorkableBoard(board);
  throw new Error(`ATS tidak dikenal: ${board.ats}`);
}

export async function scanValidJobs({
  limit = 12,
  boardFilter = null,
  includeLinkedin = true,
  verifyLive = true,
  watchlistPath = WATCHLIST_PATH,
} = {}) {
  const cfg = JSON.parse(fs.readFileSync(watchlistPath, "utf8"));
  const boards = (cfg.boards || []).filter(
    (b) =>
      !boardFilter ||
      b.company.toLowerCase().includes(boardFilter.toLowerCase()) ||
      b.ats.toLowerCase() === boardFilter.toLowerCase()
  );

  const boardTasks = boards.map((b) => fetchBoard(b));
  const liQueries = includeLinkedin && !boardFilter
    ? ["Marketing", "Operations"]
    : [];

  const boardSettled = await Promise.allSettled(boardTasks);
  // Sequential small delay for LinkedIn guest search to avoid 429 burst throttling
  const liSettled = [];
  for (const q of liQueries) {
    try {
      const rows = await fetchLinkedinIndonesia(q, 4, 7);
      liSettled.push({ status: "fulfilled", value: rows });
    } catch (reason) {
      liSettled.push({ status: "rejected", reason });
    }
    await new Promise((r) => setTimeout(r, 900));
  }

  const boardSummary = [];
  const eligible = [];
  const rejected = [];

  boardSettled.forEach((res, idx) => {
    const b = boards[idx];
    if (res.status !== "fulfilled") {
      boardSummary.push({ company: b.company, ats: b.ats, ok: false, error: res.reason?.message });
      return;
    }
    let kept = 0;
    for (const j of res.value) {
      if (!isIndonesiaEligible(j, cfg.remote_eligible_keywords)) continue;
      const qc = isScamOrLowQuality(j, cfg.excluded_title_patterns);
      if (qc.blocked) {
        rejected.push({ company: j.company, title: j.title, reason: qc.reason });
        continue;
      }
      eligible.push(j);
      kept++;
    }
    boardSummary.push({ company: b.company, ats: b.ats, total_open: res.value.length, eligible: kept, ok: true });
  });

  liSettled.forEach((res, idx) => {
    const q = liQueries[idx];
    if (res.status !== "fulfilled") {
      boardSummary.push({ company: `LinkedIn:${q}`, ats: "linkedin_guest", ok: false, error: res.reason?.message });
      return;
    }
    let kept = 0;
    for (const j of res.value) {
      const qc = isScamOrLowQuality(j, cfg.excluded_title_patterns);
      if (qc.blocked) {
        rejected.push({ company: j.company, title: j.title, reason: qc.reason });
        continue;
      }
      eligible.push(j);
      kept++;
    }
    boardSummary.push({ company: `LinkedIn:${q}`, ats: "linkedin_guest", total_open: res.value.length, eligible: kept, ok: true });
  });

  // Deduplicate + diversify across companies & industries so feed stays fresh and balanced
  const seenKeys = new Set();
  const byIndustry = new Map();
  for (const j of eligible) {
    const industry = classifyIndustry(j.company, j.title, j.industry);
    const email = extractApplyEmail(j.description);
    const applyMethod = j.apply_url ? "url" : email ? "email" : null;
    if (!applyMethod) continue;
    const dedupKey = buildDedupKey(j.company, j.title, applyMethod === "url" ? j.apply_url : email);
    if (seenKeys.has(dedupKey)) continue;
    seenKeys.add(dedupKey);
    const enriched = {
      dedup_key: dedupKey,
      title: j.title.trim().slice(0, 140),
      company: j.company.trim().slice(0, 100),
      industry,
      location: j.location.trim().slice(0, 120),
      work_mode: detectWorkMode(j.location, j.work_mode, j.description),
      seniority: detectSeniority(j.title),
      source_ats: j.source_ats,
      apply_method: applyMethod,
      apply_url: applyMethod === "url" ? j.apply_url : null,
      apply_email: applyMethod === "email" ? email : null,
      email_subject: applyMethod === "email" ? `Lamaran - ${j.title.trim().slice(0, 60)}` : null,
      salary_text: null,
      summary: stripHtml(j.description).slice(0, 420),
      posted_date: j.posted_date || new Date().toISOString().slice(0, 10),
    };
    if (!byIndustry.has(industry)) byIndustry.set(industry, []);
    byIndustry.get(industry).push(enriched);
  }

  // Round-robin pick across industries (preferring >= 2 per industry so backup exists!)
  const candidates = [];
  const groups = [...byIndustry.values()].map((list) =>
    list.sort((a, b) => String(b.posted_date || "").localeCompare(String(a.posted_date || "")))
  );
  for (let round = 0; round < 4 && candidates.length < limit * 2; round++) {
    for (const g of groups) {
      if (g[round]) candidates.push(g[round]);
    }
  }

  // Live URL validation on top candidates
  const verified = [];
  const failedVerify = [];
  for (const cand of candidates) {
    if (verified.length >= limit) break;
    if (!verifyLive || cand.apply_method === "email") {
      verified.push({ ...cand, last_verified_at: new Date().toISOString() });
      continue;
    }
    const check = await verifyUrlActive(cand.apply_url);
    if (check.valid) {
      verified.push({
        ...cand,
        last_verified_at: new Date().toISOString(),
        verify_note: check.warning || `HTTP ${check.status}`,
      });
    } else {
      failedVerify.push({ company: cand.company, title: cand.title, url: cand.apply_url, reason: check.reason });
    }
  }

  return {
    scanned_at: new Date().toISOString(),
    boards_summary: boardSummary,
    eligible_count: eligible.length,
    rejected_scam_or_closed: rejected.length,
    failed_live_verify: failedVerify,
    verified_count: verified.length,
    jobs: verified,
  };
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run") || !args.includes("--sync");
  const sync = args.includes("--sync");
  const includeLinkedin = !args.includes("--no-linkedin");
  const limIdx = args.indexOf("--limit");
  const limit = limIdx !== -1 ? Math.max(2, Math.min(30, parseInt(args[limIdx + 1], 10) || 12)) : 12;
  const bIdx = args.indexOf("--board");
  const boardFilter = bIdx !== -1 ? args[bIdx + 1] : null;

  const result = await scanValidJobs({ limit, boardFilter, includeLinkedin, verifyLive: true });
  console.log(JSON.stringify(result, null, 2));

  if (sync && !dryRun) {
    const appUrl = (process.env.APP_URL || "").replace(/\/$/, "");
    const cronSecret = (process.env.CRON_SECRET || "").trim();
    if (!appUrl || !cronSecret) {
      throw new Error("APP_URL dan CRON_SECRET wajib diset untuk mode --sync.");
    }
    const res = await fetch(`${appUrl}/api/cron/catatancompany-jobs-sync`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${cronSecret}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ jobs: result.jobs }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(`Sync ke Supabase gagal (HTTP ${res.status}): ${JSON.stringify(body)}`);
    }
    console.log("[valid-job-finder] SYNC_OK:", JSON.stringify(body));
  }
}

const isCli = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isCli) {
  main().catch((err) => {
    console.error("[valid-job-finder] ERROR:", err.message);
    process.exit(1);
  });
}
