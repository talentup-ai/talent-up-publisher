import { NextResponse } from "next/server";
import { isAuthenticated, verifyCronSecret } from "@/lib/auth";
import {
  getCatatanAutoConfig,
  publishCatatanCompanyIgFeed,
  sendTelegramReport,
} from "@/lib/catatancompany-engine";

export const maxDuration = 60;

export async function POST(request: Request) {
  const authorizedByCron = verifyCronSecret(request.headers.get("authorization"));
  const authorizedBySession = authorizedByCron ? true : await isAuthenticated();

  if (!authorizedBySession) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const config = await getCatatanAutoConfig();
    if (authorizedByCron && !config.ig_feed_enabled) {
      return NextResponse.json({
        ok: true,
        skipped: true,
        reason: "Auto-publish IG Carousel @catatancompany sedang OFF.",
      });
    }

    const url = new URL(request.url);
    const postId = url.searchParams.get("postId")?.trim() || undefined;
    const result = await publishCatatanCompanyIgFeed(postId);

    if (authorizedByCron && result.permalink) {
      await sendTelegramReport(
        `IG Carousel Monograf @catatancompany tayang!\nSlide: ${result.slidesCount}\nLink: ${result.permalink}`
      ).catch(() => {});
    }

    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Auto-publish IG Carousel gagal.";
    await sendTelegramReport(`ERROR IG Carousel @catatancompany\nDetail: ${message}`).catch(
      () => {}
    );
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
