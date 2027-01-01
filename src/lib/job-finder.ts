import crypto from "node:crypto";
import { getSupabaseAdmin } from "@/lib/supabase";

export type JobWorkMode = "remote" | "hybrid" | "onsite";
export type JobApplyMethod = "url" | "email";
export type JobQueueStatus =
  | "queued"
  | "backup"
  | "teased"
  | "dropped"
  | "expired"
  | "failed";

export interface ValidJobInput {
  dedup_key?: string;
  title: string;
  company: string;
  industry: string;
  location: string;
  work_mode: JobWorkMode;
  seniority?: string | null;
  source_ats: string;
  apply_method: JobApplyMethod;
  apply_url?: string | null;
  apply_email?: string | null;
  email_subject?: string | null;
  salary_text?: string | null;
  summary?: string | null;
  posted_date?: string | null;
  last_verified_at?: string | null;
}

export interface JobQueueRow {
  id: string;
  dedup_key: string;
  title: string;
  company: string;
  industry: string;
  location: string;
  work_mode: JobWorkMode;
  seniority: string | null;
  source_ats: string;
  apply_method: JobApplyMethod;
  apply_url: string | null;
  apply_email: string | null;
  email_subject: string | null;
  salary_text: string | null;
  summary: string | null;
  posted_date: string | null;
  last_verified_at: string | null;
  status: JobQueueStatus;
  cycle_date: string | null;
  paired_primary_id: string | null;
  day1_post_id: string | null;
  day2_post_id: string | null;
  replaced_by_id: string | null;
  error_message: string | null;
  created_at: string;
  updated_at: string;
}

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

const EMAIL_RE = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i;

export function getJakartaDayOfWeek(date = new Date()): number {
  const wd = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Jakarta",
    weekday: "short",
  }).format(date);
  const map: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };
  return map[wd] ?? date.getUTCDay();
}

export function buildJobDedupKey(company: string, title: string, applyTarget: string): string {
  const norm = `${company}|${title}|${applyTarget}`
    .toLowerCase()
    .replace(/https?:\/\/(www\.)?/g, "")
    .replace(/\?.*$/, "")
    .replace(/[^a-z0-9|]/g, "")
    .trim();
  return crypto.createHash("sha256").update(norm).digest("hex").slice(0, 24);
}

export async function verifyJobLive(job: Pick<JobQueueRow, "apply_method" | "apply_url" | "apply_email">): Promise<{
  valid: boolean;
  reason?: string;
  status?: number;
}> {
  if (job.apply_method === "email") {
    const email = String(job.apply_email || "").trim();
    if (!EMAIL_RE.test(email)) {
      return { valid: false, reason: "Format email rekrutmen tidak valid." };
    }
    if (/(noreply|no-reply|example\.com|test\.com)/i.test(email)) {
      return { valid: false, reason: "Alamat email placeholder / noreply." };
    }
    return { valid: true };
  }

  const url = String(job.apply_url || "").trim();
  if (!url || !/^https?:\/\//i.test(url)) {
    return { valid: false, reason: "URL apply kosong atau tidak valid." };
  }
  // Link WhatsApp rekruter manual (wa.me) sering membatasi crawler otomatis; validasi format nomornya saja.
  if (/^https:\/\/wa\.me\/\d{8,15}(\?.*)?$/i.test(url)) {
    return { valid: true };
  }

  try {
    const res = await fetch(url, {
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

    const finalUrl = res.url || url;
    if (/\/(404|not-found|expired|closed)(\/|$|\?)/i.test(finalUrl)) {
      return { valid: false, status: res.status, reason: `Redirect ke halaman tutup (${finalUrl})` };
    }

    const contentType = res.headers.get("content-type") || "";
    if (contentType.includes("text/html")) {
      const bodySnippet = (await res.text()).slice(0, 60000).toLowerCase();
      for (const phrase of CLOSED_PHRASES) {
        if (bodySnippet.includes(phrase)) {
          return { valid: false, status: res.status, reason: `Halaman memuat "${phrase}"` };
        }
      }
    }

    if (res.status === 403 || res.status === 429) {
      return { valid: true, status: res.status, reason: `Anti-bot HTTP ${res.status}` };
    }

    return { valid: res.ok, status: res.status };
  } catch (err) {
    return { valid: false, reason: err instanceof Error ? err.message : String(err) };
  }
}

export async function syncJobsToQueue(jobs: ValidJobInput[]): Promise<{
  received: number;
  inserted: number;
  skippedInvalid: number;
  queuedCount: number;
  backupCount: number;
}> {
  const sb = getSupabaseAdmin();
  const cleanRows: Array<Record<string, unknown>> = [];
  let skippedInvalid = 0;

  // Query existing queued/backup rows; if >= 3 manual owner jobs are queued, keep auto-scanned arrivals as backup
  const { data: existingQueued } = await sb
    .from("job_post_queue")
    .select("industry, source_ats, status")
    .in("status", ["queued", "backup"]);
  const seenIndustry = new Set<string>(
    (existingQueued ?? []).map((r) => String((r as { industry: string }).industry || "").toLowerCase())
  );
  const manualQueuedCount = (existingQueued ?? []).filter(
    (r) =>
      (r as { status?: string; source_ats?: string }).status === "queued" &&
      (r as { status?: string; source_ats?: string }).source_ats === "manual"
  ).length;
  const preferBackupForAuto = manualQueuedCount >= 3;

  let queuedCount = 0;
  let backupCount = 0;

  for (const raw of jobs) {
    const title = String(raw.title || "").trim().slice(0, 140);
    const company = String(raw.company || "").trim().slice(0, 100);
    const industry = String(raw.industry || "Korporasi & Bisnis").trim().slice(0, 80);
    const location = String(raw.location || "Indonesia").trim().slice(0, 120);
    const applyMethod: JobApplyMethod = raw.apply_method === "email" ? "email" : "url";
    const applyUrl = applyMethod === "url" ? String(raw.apply_url || "").trim() : null;
    const applyEmail = applyMethod === "email" ? String(raw.apply_email || "").trim().toLowerCase() : null;

    if (!title || !company || (applyMethod === "url" && !applyUrl) || (applyMethod === "email" && !applyEmail)) {
      skippedInvalid++;
      continue;
    }

    const dedupKey = raw.dedup_key || buildJobDedupKey(company, title, applyUrl || applyEmail || "");
    const indLow = industry.toLowerCase();
    const isManual = String(raw.source_ats || "").toLowerCase() === "manual";
    const status: JobQueueStatus =
      !isManual && (preferBackupForAuto || seenIndustry.has(indLow)) ? "backup" : "queued";
    seenIndustry.add(indLow);
    if (status === "queued") queuedCount++;
    else backupCount++;

    cleanRows.push({
      dedup_key: dedupKey,
      title,
      company,
      industry,
      location,
      work_mode: raw.work_mode === "hybrid" ? "hybrid" : raw.work_mode === "onsite" ? "onsite" : "remote",
      seniority: raw.seniority ? String(raw.seniority).slice(0, 40) : null,
      source_ats: String(raw.source_ats || "public_ats").slice(0, 40),
      apply_method: applyMethod,
      apply_url: applyUrl,
      apply_email: applyEmail,
      email_subject: applyMethod === "email" ? String(raw.email_subject || `Lamaran - ${title}`).slice(0, 120) : null,
      salary_text: raw.salary_text ? String(raw.salary_text).slice(0, 80) : null,
      summary: raw.summary ? String(raw.summary).slice(0, 450) : null,
      posted_date: raw.posted_date || new Date().toISOString().slice(0, 10),
      last_verified_at: raw.last_verified_at || new Date().toISOString(),
      status,
    });
  }

  if (cleanRows.length === 0) {
    return { received: jobs.length, inserted: 0, skippedInvalid, queuedCount: 0, backupCount: 0 };
  }

  const { data, error } = await sb
    .from("job_post_queue")
    .upsert(cleanRows, { onConflict: "dedup_key", ignoreDuplicates: true })
    .select("id");

  if (error) {
    throw new Error(`Supabase sync job_post_queue gagal: ${error.message}`);
  }

  return {
    received: jobs.length,
    inserted: data?.length ?? 0,
    skippedInvalid,
    queuedCount,
    backupCount,
  };
}

/**
 * Resolve which job to drop on Day 2:
 * - Re-verify the teased primary job first.
 * - If expired/dead, mark primary 'expired', try paired/same-industry valid backup,
 *   and if still none in same industry, try any valid queued/backup job.
 */
export async function resolveDay2Job(
  primary: JobQueueRow,
  candidates: JobQueueRow[],
  verifyFn: (job: JobQueueRow) => Promise<{ valid: boolean; reason?: string }> = verifyJobLive
): Promise<{
  selected: JobQueueRow | null;
  replacedPrimary: boolean;
  expiredReason?: string;
  expiredIds: string[];
}> {
  const expiredIds: string[] = [];
  const primaryCheck = await verifyFn(primary);
  if (primaryCheck.valid) {
    return { selected: primary, replacedPrimary: false, expiredIds };
  }

  expiredIds.push(primary.id);
  const expiredReason = primaryCheck.reason || "Link/lowongan sudah tidak aktif.";

  // 1. Prioritize explicitly paired backup -> same-industry backup -> same-industry queued -> any valid backup/queued
  const paired = candidates.filter((c) => c.id !== primary.id && c.paired_primary_id === primary.id);
  const sameInd = candidates.filter(
    (c) =>
      c.id !== primary.id &&
      c.paired_primary_id !== primary.id &&
      c.industry.toLowerCase() === primary.industry.toLowerCase()
  );
  const others = candidates.filter(
    (c) =>
      c.id !== primary.id &&
      c.paired_primary_id !== primary.id &&
      c.industry.toLowerCase() !== primary.industry.toLowerCase()
  );

  for (const cand of [...paired, ...sameInd, ...others]) {
    const check = await verifyFn(cand);
    if (check.valid) {
      return { selected: cand, replacedPrimary: true, expiredReason, expiredIds };
    }
    expiredIds.push(cand.id);
  }

  return { selected: null, replacedPrimary: true, expiredReason, expiredIds };
}
