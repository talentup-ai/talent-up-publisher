import { NextResponse } from "next/server";
import { isAuthenticated, verifyCronSecret } from "@/lib/auth";
import { runCatatanCompanyPost, sendTelegramReport } from "@/lib/catatancompany-engine";

export const maxDuration = 60;

export async function POST(request: Request) {
  const authorizedByCron = verifyCronSecret(request.headers.get("authorization"));
  const authorizedBySession = authorizedByCron ? true : await isAuthenticated();

  if (!authorizedBySession) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const url = new URL(request.url);
    const force = url.searchParams.get("force") === "1" && !authorizedByCron;
    const slotParam = url.searchParams.get("slot")?.trim() || undefined;
    const result = await runCatatanCompanyPost({
      force,
      slotLabel: slotParam || (authorizedByCron ? "cron" : "manual"),
    });
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Auto-post @catatancompany gagal.";
    if (!(err && typeof err === "object" && (err as { telegramNotified?: boolean }).telegramNotified)) {
      await sendTelegramReport(`ERROR Auto-Post @catatancompany\nDetail: ${message}`);
    }
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
