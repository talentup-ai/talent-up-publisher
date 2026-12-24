import { NextResponse } from "next/server";
import { isAuthenticated, verifyCronSecret } from "@/lib/auth";
import {
  runCatatanCompanyEvaluation,
  sendTelegramReport,
  type CatatanEvalPeriod,
} from "@/lib/catatancompany-engine";

export const maxDuration = 60;

export async function POST(request: Request) {
  const authorizedByCron = verifyCronSecret(request.headers.get("authorization"));
  const authorizedBySession = authorizedByCron ? true : await isAuthenticated();

  if (!authorizedBySession) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const url = new URL(request.url);
    const rawPeriod = url.searchParams.get("period");
    const period: CatatanEvalPeriod =
      rawPeriod === "weekly" || rawPeriod === "monthly" ? rawPeriod : "daily";
    const result = await runCatatanCompanyEvaluation(period);
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Evaluasi @catatancompany gagal.";
    await sendTelegramReport(`ERROR Evaluasi @catatancompany\nDetail: ${message}`);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
