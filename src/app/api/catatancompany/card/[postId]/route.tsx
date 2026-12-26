import fs from "node:fs";
import path from "node:path";
import { ImageResponse } from "next/og";
import { getSupabaseAdmin } from "@/lib/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function loadLogoDataUrl(filename: string): string {
  const fullPath = path.join(process.cwd(), "public", "catatancompany", filename);
  const buf = fs.readFileSync(fullPath);
  return `data:image/png;base64,${buf.toString("base64")}`;
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ postId: string }> }
) {
  const { postId } = await context.params;
  if (!postId || !/^[0-9a-f-]{36}$/i.test(postId)) {
    return new Response("Invalid postId", { status: 400 });
  }

  const sb = getSupabaseAdmin();
  const { data: post, error } = await sb
    .from("threads_auto_posts")
    .select("id, root_text, topic_tag, pillar")
    .eq("id", postId)
    .maybeSingle();

  if (error || !post) {
    return new Response("Post not found", { status: 404 });
  }

  const rawText = String(post.root_text || "").trim();
  const paragraphs = rawText
    .split(/\n{2,}/)
    .map((p) => p.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .slice(0, 5);

  const hook = paragraphs[0] || rawText;
  const bodyParagraphs = paragraphs.slice(1);
  const topicLabel =
    String(post.topic_tag || "").trim() ||
    (post.pillar === "bocoran_hr"
      ? "HR Indonesia"
      : post.pillar === "leadership_tim"
      ? "Leadership"
      : post.pillar === "tips_karir_cv"
      ? "Tips Kerja"
      : post.pillar === "info_loker"
      ? "Info Loker"
      : "Dunia Kerja");

  const logoInline = loadLogoDataUrl("logo-inline.png");
  const avatar = loadLogoDataUrl("avatar.png");
  const symbol = loadLogoDataUrl("symbol.png");

  const totalChars = Array.from(rawText).length;
  const bodyFontSize = totalChars > 380 ? 32 : totalChars > 260 ? 36 : 40;
  const hookFontSize = totalChars > 380 ? 36 : 42;

  return new ImageResponse(
    (
      <div
        style={{
          width: "1080px",
          height: "1350px",
          backgroundColor: "#F4F1EA",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          padding: "72px",
          position: "relative",
          color: "#141413",
          fontFamily: "sans-serif",
        }}
      >
        {/* Top bar */}
        <div
          style={{
            position: "absolute",
            top: "56px",
            left: "72px",
            right: "72px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={logoInline}
            alt="Catatan Company"
            width={256}
            height={44}
            style={{ objectFit: "contain" }}
          />
          <div
            style={{
              display: "flex",
              backgroundColor: "#FFFFFF",
              border: "2px solid rgba(184, 74, 46, 0.28)",
              color: "#9E3C23",
              padding: "10px 24px",
              borderRadius: "999px",
              fontSize: "22px",
              fontWeight: 700,
            }}
          >
            {topicLabel}
          </div>
        </div>

        {/* Main Threads-style Card */}
        <div
          style={{
            width: "100%",
            display: "flex",
            flexDirection: "column",
            backgroundColor: "#FFFFFF",
            borderRadius: "40px",
            border: "2px solid rgba(20, 20, 19, 0.08)",
            boxShadow: "0 28px 72px rgba(20, 20, 19, 0.08)",
            padding: "64px 62px 54px",
            position: "relative",
            overflow: "hidden",
          }}
        >
          {/* Terracotta top bar */}
          <div
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              width: "100%",
              height: "8px",
              backgroundColor: "#B84A2E",
              display: "flex",
            }}
          />

          {/* Subtle watermark */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={symbol}
            alt=""
            width={290}
            height={290}
            style={{
              position: "absolute",
              right: "-48px",
              bottom: "-48px",
              opacity: 0.05,
            }}
          />

          {/* Card Header */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              marginBottom: "40px",
            }}
          >
            <div style={{ display: "flex", alignItems: "center" }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={avatar}
                alt="@catatancompany"
                width={86}
                height={86}
                style={{
                  borderRadius: "50%",
                  border: "2px solid rgba(20, 20, 19, 0.08)",
                  marginRight: "24px",
                }}
              />
              <div style={{ display: "flex", flexDirection: "column" }}>
                <div
                  style={{
                    fontSize: "32px",
                    fontWeight: 700,
                    color: "#141413",
                    lineHeight: 1.15,
                  }}
                >
                  Catatan Company | HR &amp; Karir
                </div>
                <div
                  style={{
                    fontSize: "24px",
                    fontWeight: 500,
                    color: "#6B6A66",
                    marginTop: "6px",
                  }}
                >
                  @catatancompany
                </div>
              </div>
            </div>
            <div
              style={{
                width: "48px",
                height: "48px",
                borderRadius: "13px",
                backgroundColor: "#141413",
                color: "#F4F1EA",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "28px",
                fontWeight: 800,
              }}
            >
              @
            </div>
          </div>

          {/* Hook */}
          <div
            style={{
              display: "flex",
              fontSize: `${hookFontSize}px`,
              fontWeight: 700,
              lineHeight: 1.36,
              color: "#141413",
              borderLeft: "6px solid #B84A2E",
              paddingLeft: "24px",
              marginBottom: bodyParagraphs.length > 0 ? "30px" : "0px",
            }}
          >
            {hook}
          </div>

          {/* Body paragraphs */}
          <div style={{ display: "flex", flexDirection: "column" }}>
            {bodyParagraphs.map((para, idx) => (
              <div
                key={idx}
                style={{
                  display: "flex",
                  fontSize: `${bodyFontSize}px`,
                  lineHeight: 1.48,
                  color: "#1F1F1D",
                  marginBottom: idx === bodyParagraphs.length - 1 ? "0px" : "24px",
                }}
              >
                {para}
              </div>
            ))}
          </div>

          {/* Divider + Footer */}
          <div
            style={{
              height: "2px",
              backgroundColor: "rgba(20, 20, 19, 0.09)",
              marginTop: "46px",
              marginBottom: "28px",
              display: "flex",
            }}
          />
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              fontSize: "23px",
              color: "#6B6A66",
            }}
          >
            <div style={{ display: "flex" }}>Follow buat catatan dunia kerja lainnya</div>
            <div style={{ display: "flex", color: "#141413", fontWeight: 700 }}>
              <span>by&nbsp;</span>
              <span style={{ color: "#9E3C23" }}>Talent Up</span>
            </div>
          </div>
        </div>
      </div>
    ),
    {
      width: 1080,
      height: 1350,
    }
  );
}
