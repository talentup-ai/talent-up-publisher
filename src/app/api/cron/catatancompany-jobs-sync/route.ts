import { NextResponse } from "next/server";
import { isAuthenticated, verifyCronSecret } from "@/lib/auth";
import { syncJobsToQueue, type ValidJobInput } from "@/lib/job-finder";

export const maxDuration = 60;

export async function POST(request: Request) {
  const authorizedByCron = verifyCronSecret(request.headers.get("authorization"));
  const authorizedBySession = authorizedByCron ? true : await isAuthenticated();

  if (!authorizedBySession) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await request.json().catch(() => ({}))) as { jobs?: ValidJobInput[] };
    const jobs = Array.isArray(body.jobs) ? body.jobs.slice(0, 40) : [];
    if (jobs.length === 0) {
      return NextResponse.json({ ok: true, received: 0, inserted: 0, message: "Tidak ada loker untuk disinkronkan." });
    }
    const result = await syncJobsToQueue(jobs);
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Sync job_post_queue gagal.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
