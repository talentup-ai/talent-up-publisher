import fs from "node:fs";
import path from "node:path";
import { ImageResponse } from "next/og";
import { buildMonographSlides } from "@/lib/catatancompany-carousel";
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
  context: { params: Promise<{ postId: string; slide: string }> }
) {
  const { postId, slide: rawSlide } = await context.params;
  if (!postId || !/^[0-9a-f-]{36}$/i.test(postId)) {
    return new Response("Invalid postId", { status: 400 });
  }
  const slideIndex = Number(rawSlide);
  if (!Number.isInteger(slideIndex) || slideIndex < 0 || slideIndex > 9) {
    return new Response("Invalid slide index", { status: 400 });
  }

  const sb = getSupabaseAdmin();
  const { data: post, error } = await sb
    .from("threads_auto_posts")
    .select("id, root_text, replies_json, topic_tag, pillar")
    .eq("id", postId)
    .maybeSingle();

  if (error || !post) {
    return new Response("Post not found", { status: 404 });
  }

  const slides = buildMonographSlides(post);
  const slide = slides[Math.min(slideIndex, slides.length - 1)];
  const pageLabel = `${String(slide.index + 1).padStart(2, "0")} / ${String(slide.total).padStart(2, "0")}`;

  const logoInline = loadLogoDataUrl("logo-inline.png");
  const symbol = loadLogoDataUrl("symbol.png");

  const isCover = slide.layout === "cover";
  const isClosing = slide.layout === "closing";

  return new ImageResponse(
    (
      <div
        style={{
          width: "1080px",
          height: "1350px",
          backgroundColor: "#F4F1EA",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "64px 72px 60px",
          position: "relative",
          color: "#141413",
          fontFamily: "sans-serif",
        }}
      >
        {/* Subtle brand watermark */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={symbol}
          alt=""
          width={320}
          height={320}
          style={{
            position: "absolute",
            right: "-64px",
            bottom: "90px",
            opacity: 0.04,
          }}
        />

        {/* Editorial Top Header */}
        <div style={{ display: "flex", flexDirection: "column", width: "100%" }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              paddingBottom: "22px",
              borderBottom: "4px solid #B84A2E",
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={logoInline}
              alt="Catatan Company"
              width={236}
              height={40}
              style={{ objectFit: "contain" }}
            />
            <div
              style={{
                display: "flex",
                fontSize: "24px",
                fontWeight: 800,
                letterSpacing: "0.08em",
                color: "#9E3C23",
              }}
            >
              {pageLabel}
            </div>
          </div>

          <div
            style={{
              display: "flex",
              marginTop: "28px",
              fontSize: "22px",
              fontWeight: 700,
              letterSpacing: "0.1em",
              color: "#9E3C23",
            }}
          >
            {slide.kicker}
          </div>
        </div>

        {/* Center Editorial Content */}
        {isCover ? (
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              justifyContent: "center",
              flexGrow: 1,
              paddingTop: "24px",
              paddingBottom: "24px",
            }}
          >
            <div
              style={{
                display: "flex",
                fontSize: slide.title.length > 90 ? "62px" : "74px",
                fontWeight: 800,
                lineHeight: 1.12,
                color: "#141413",
                fontFamily: "Georgia, serif",
                letterSpacing: "-0.02em",
              }}
            >
              {slide.title}
            </div>

            <div
              style={{
                display: "flex",
                width: "120px",
                height: "6px",
                backgroundColor: "#B84A2E",
                marginTop: "42px",
                marginBottom: "38px",
              }}
            />

            <div
              style={{
                display: "flex",
                fontSize: "34px",
                lineHeight: 1.48,
                color: "#3A3935",
                maxWidth: "880px",
              }}
            >
              {slide.body}
            </div>
          </div>
        ) : isClosing ? (
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              justifyContent: "center",
              flexGrow: 1,
              gap: "28px",
            }}
          >
            <div
              style={{
                display: "flex",
                fontSize: "58px",
                fontWeight: 800,
                lineHeight: 1.15,
                color: "#141413",
                fontFamily: "Georgia, serif",
              }}
            >
              {slide.title}
            </div>

            <div
              style={{
                display: "flex",
                flexDirection: "column",
                backgroundColor: "#FFFFFF",
                border: "2px solid rgba(20, 20, 19, 0.1)",
                borderTop: "8px solid #141413",
                borderRadius: "20px",
                padding: "40px 44px",
                gap: "24px",
              }}
            >
              {(slide.items ?? []).map((item, idx) => (
                <div
                  key={idx}
                  style={{
                    display: "flex",
                    alignItems: "flex-start",
                    gap: "22px",
                    paddingBottom: idx === (slide.items?.length ?? 1) - 1 ? "0px" : "20px",
                    borderBottom:
                      idx === (slide.items?.length ?? 1) - 1
                        ? "none"
                        : "1px solid rgba(20, 20, 19, 0.1)",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      fontSize: "28px",
                      fontWeight: 800,
                      color: "#B84A2E",
                      minWidth: "48px",
                    }}
                  >
                    {`0${idx + 1}`}
                  </div>
                  <div
                    style={{
                      display: "flex",
                      fontSize: "30px",
                      lineHeight: 1.42,
                      color: "#1F1F1D",
                    }}
                  >
                    {item}
                  </div>
                </div>
              ))}
            </div>

            <div
              style={{
                display: "flex",
                backgroundColor: "#141413",
                color: "#F4F1EA",
                borderRadius: "16px",
                padding: "28px 36px",
                fontSize: "28px",
                lineHeight: 1.4,
                fontWeight: 600,
              }}
            >
              {slide.body}
            </div>
          </div>
        ) : slide.layout === "checklist" && slide.items?.length ? (
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              justifyContent: "center",
              flexGrow: 1,
              gap: "30px",
            }}
          >
            <div
              style={{
                display: "flex",
                fontSize: "54px",
                fontWeight: 800,
                lineHeight: 1.15,
                color: "#141413",
                fontFamily: "Georgia, serif",
              }}
            >
              {slide.title}
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
              {slide.items.map((item, idx) => (
                <div
                  key={idx}
                  style={{
                    display: "flex",
                    alignItems: "flex-start",
                    backgroundColor: "#FFFFFF",
                    border: "2px solid rgba(20, 20, 19, 0.08)",
                    borderLeft: "8px solid #B84A2E",
                    borderRadius: "16px",
                    padding: "28px 34px",
                    gap: "24px",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      fontSize: "30px",
                      fontWeight: 800,
                      color: "#9E3C23",
                      minWidth: "50px",
                    }}
                  >
                    {`0${idx + 1}`}
                  </div>
                  <div
                    style={{
                      display: "flex",
                      fontSize: "32px",
                      lineHeight: 1.45,
                      color: "#1F1F1D",
                    }}
                  >
                    {item}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              justifyContent: "center",
              flexGrow: 1,
              gap: "36px",
            }}
          >
            <div
              style={{
                display: "flex",
                fontSize: "56px",
                fontWeight: 800,
                lineHeight: 1.16,
                color: "#141413",
                fontFamily: "Georgia, serif",
              }}
            >
              {slide.title}
            </div>

            <div
              style={{
                display: "flex",
                flexDirection: "column",
                backgroundColor: slide.layout === "callout" ? "#FFFFFF" : "transparent",
                border:
                  slide.layout === "callout" ? "2px solid rgba(20, 20, 19, 0.1)" : "none",
                borderLeft: "10px solid #B84A2E",
                borderRadius: slide.layout === "callout" ? "20px" : "0px",
                padding: slide.layout === "callout" ? "48px 46px" : "8px 0px 8px 38px",
              }}
            >
              <div
                style={{
                  display: "flex",
                  fontSize: slide.body.length > 220 ? "36px" : "42px",
                  lineHeight: 1.48,
                  color: "#1F1F1D",
                  fontWeight: slide.layout === "insight" ? 500 : 400,
                }}
              >
                {slide.body}
              </div>
            </div>
          </div>
        )}

        {/* Editorial Footer */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            paddingTop: "24px",
            borderTop: "2px solid rgba(20, 20, 19, 0.14)",
            fontSize: "24px",
            color: "#575652",
          }}
        >
          <div style={{ display: "flex", fontWeight: 600 }}>{slide.footnote || ""}</div>
          <div style={{ display: "flex", fontWeight: 700, color: "#141413" }}>
            <span>@catatancompany&nbsp;</span>
            <span style={{ color: "#9E3C23" }}>· Talent Up</span>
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
