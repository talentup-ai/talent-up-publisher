"use client";

import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  Link2,
  Loader2,
  Save,
  ShieldCheck,
  Unlink,
} from "lucide-react";
import type {
  AppSettings,
  LinkedInTargetType,
  OAuthProvider,
  TikTokMode,
  YouTubePrivacy,
} from "@/lib/types";

interface ConnectionItem {
  provider: OAuthProvider;
  accountName: string | null;
  expiresAt: string | null;
  updatedAt: string;
  details: {
    igUsername: string | null;
    fbPageName: string | null;
    liPersonUrn: string | null;
  };
}

interface EnvConfigured {
  meta: boolean;
  youtube: boolean;
  linkedin: boolean;
  tiktok: boolean;
  threads?: boolean;
  r2: boolean;
  portfolio?: boolean;
  gemini?: boolean;
}

const PROVIDERS: Array<{
  id: OAuthProvider;
  title: string;
  subtitle: string;
  envHint: string;
}> = [
  {
    id: "meta",
    title: "Meta (Instagram Reels + Collab & Facebook Reels)",
    subtitle: "Hubungkan Facebook Page yang terhubung dengan akun IG Business/Creator Talent Up.",
    envHint: "META_APP_ID & META_APP_SECRET",
  },
  {
    id: "youtube",
    title: "YouTube Shorts (Google OAuth)",
    subtitle: "Mendukung native scheduling langsung ke YouTube Studio.",
    envHint: "GOOGLE_CLIENT_ID & GOOGLE_CLIENT_SECRET",
  },
  {
    id: "linkedin",
    title: "LinkedIn Video",
    subtitle: "Profil pribadi langsung aktif; Company Page membutuhkan Community Management API.",
    envHint: "LINKEDIN_CLIENT_ID & LINKEDIN_CLIENT_SECRET",
  },
  {
    id: "tiktok",
    title: "TikTok Content Posting API",
    subtitle: "Bisa pakai mode Draft Inbox (langsung jalan) atau Direct Post (setelah audit).",
    envHint: "TIKTOK_CLIENT_KEY & TIKTOK_CLIENT_SECRET",
  },
  {
    id: "threads",
    title: "Threads (Video & Auto-Split Utas Teks)",
    subtitle: "Publish video & tulisan (otomatis terpecah jadi beberapa utas jika >500 karakter).",
    envHint: "THREADS_APP_ID & THREADS_APP_SECRET",
  },
];

export function SettingsView() {
  const searchParams = useSearchParams();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [connections, setConnections] = useState<ConnectionItem[]>([]);
  const [envConfigured, setEnvConfigured] = useState<EnvConfigured>({
    meta: false,
    youtube: false,
    linkedin: false,
    tiktok: false,
    r2: false,
  });

  const [defaultIgCollab, setDefaultIgCollab] = useState("");
  const [tiktokMode, setTiktokMode] = useState<TikTokMode>("DRAFT_INBOX");
  const [youtubePrivacy, setYoutubePrivacy] = useState<YouTubePrivacy>("public");
  const [linkedinTarget, setLinkedinTarget] = useState<LinkedInTargetType>("person");
  const [linkedinOrgUrn, setLinkedinOrgUrn] = useState("");
  const [notice, setNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/settings");
      const data = (await res.json()) as {
        settings?: AppSettings;
        connections?: ConnectionItem[];
        envConfigured?: EnvConfigured;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || "Gagal memuat pengaturan.");
      if (data.settings) {
        setDefaultIgCollab(data.settings.default_ig_collab || "");
        setTiktokMode(data.settings.tiktok_mode || "DRAFT_INBOX");
        setYoutubePrivacy(data.settings.youtube_default_privacy || "public");
        setLinkedinTarget(data.settings.linkedin_target_type || "person");
        setLinkedinOrgUrn(data.settings.linkedin_organization_urn || "");
      }
      setConnections(data.connections ?? []);
      if (data.envConfigured) setEnvConfigured(data.envConfigured);
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Gagal memuat pengaturan.",
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const connected = searchParams.get("connected");
    const err = searchParams.get("error");
    if (connected) {
      setNotice({ type: "success", text: `Akun ${connected.toUpperCase()} berhasil dihubungkan!` });
    } else if (err) {
      setNotice({ type: "error", text: err });
    }
    void loadSettings();
  }, [searchParams, loadSettings]);

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      const res = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          default_ig_collab: defaultIgCollab,
          tiktok_mode: tiktokMode,
          youtube_default_privacy: youtubePrivacy,
          linkedin_target_type: linkedinTarget,
          linkedin_organization_urn: linkedinOrgUrn,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || "Gagal menyimpan.");
      setNotice({ type: "success", text: "Pengaturan berhasil disimpan." });
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Gagal menyimpan pengaturan.",
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleDisconnect(provider: OAuthProvider) {
    if (!confirm(`Putuskan koneksi akun ${provider.toUpperCase()}?`)) return;
    await fetch(`/api/oauth/${provider}/disconnect`, { method: "POST" });
    await loadSettings();
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center rounded-2xl border border-slate-200 bg-white p-12 text-slate-500">
        <Loader2 className="mr-2 h-5 w-5 animate-spin" />
        Memuat pengaturan...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Settings & Koneksi Official API
        </h1>
        <p className="text-sm text-slate-500">
          Login OAuth sekali di awal. Semua token disimpan terenkripsi (AES-256-GCM) di Supabase.
        </p>
      </div>

      {notice && (
        <div
          className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-sm font-medium ${
            notice.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-red-200 bg-red-50 text-red-800"
          }`}
        >
          {notice.type === "success" ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0" />
          )}
          <span>{notice.text}</span>
        </div>
      )}

      {/* Status Supabase Storage */}
      <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex items-center gap-3">
          <ShieldCheck
            className={`h-5 w-5 ${envConfigured.r2 ? "text-emerald-600" : "text-amber-500"}`}
          />
          <div>
            <p className="text-sm font-semibold text-slate-900">
              Supabase Storage (Temporary Video Storage — Gratis, Tanpa Kartu Kredit)
            </p>
            <p className="text-xs text-slate-500">
              {envConfigured.r2
                ? "Terhubung ke Supabase. Video (maks 50 MB) otomatis terhapus setelah selesai dipublikasikan."
                : "Belum dikonfigurasi. Isi SUPABASE_URL & SUPABASE_SERVICE_ROLE_KEY di .env / Vercel."}
            </p>
          </div>
        </div>
        <span
          className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
            envConfigured.r2 ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"
          }`}
        >
          {envConfigured.r2 ? "Siap" : "Belum diset"}
        </span>
      </div>

      {/* Status Portfolio Article API & Gemini AI */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center gap-3">
            <ShieldCheck
              className={`h-5 w-5 ${envConfigured.portfolio ? "text-emerald-600" : "text-amber-500"}`}
            />
            <div>
              <p className="text-sm font-semibold text-slate-900">
                Portfolio Article API (nugrohoamdalportfolio.dpdns.org)
              </p>
              <p className="text-xs text-slate-500">
                {envConfigured.portfolio
                  ? "PORTFOLIO_API_SECRET aktif. Artikel SEO & social_links otomatis diterbitkan."
                  : "Isi PORTFOLIO_API_SECRET di .env / Vercel (samakan dengan backend-assistant)."}
              </p>
            </div>
          </div>
          <span
            className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${
              envConfigured.portfolio
                ? "bg-emerald-100 text-emerald-800"
                : "bg-amber-100 text-amber-800"
            }`}
          >
            {envConfigured.portfolio ? "Siap" : "Belum diset"}
          </span>
        </div>

        <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center gap-3">
            <ShieldCheck
              className={`h-5 w-5 ${envConfigured.gemini ? "text-emerald-600" : "text-amber-500"}`}
            />
            <div>
              <p className="text-sm font-semibold text-slate-900">
                Gemini AI (Video → Artikel SEO & GEO)
              </p>
              <p className="text-xs text-slate-500">
                {envConfigured.gemini
                  ? "GEMINI_API_KEY aktif untuk membaca isi video & menulis artikel otomatis."
                  : "Isi GEMINI_API_KEY gratis dari Google AI Studio (aistudio.google.com)."}
              </p>
            </div>
          </div>
          <span
            className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${
              envConfigured.gemini
                ? "bg-emerald-100 text-emerald-800"
                : "bg-amber-100 text-amber-800"
            }`}
          >
            {envConfigured.gemini ? "Siap" : "Belum diset"}
          </span>
        </div>
      </div>

      {/* OAuth Connections */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {PROVIDERS.map((p) => {
          const conn = connections.find((c) => c.provider === p.id);
          const envReady = Boolean(envConfigured[p.id]);
          return (
            <div
              key={p.id}
              className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <h2 className="font-semibold text-slate-900">{p.title}</h2>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                      conn
                        ? "bg-emerald-100 text-emerald-800"
                        : envReady
                        ? "bg-slate-100 text-slate-600"
                        : "bg-amber-100 text-amber-800"
                    }`}
                  >
                    {conn ? "Connected" : envReady ? "Belum login" : "Env belum diset"}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-500">{p.subtitle}</p>

                {conn ? (
                  <div className="mt-3 rounded-xl bg-slate-50 p-3 text-xs text-slate-700">
                    <p className="font-semibold">{conn.accountName || "Akun Terhubung"}</p>
                    {conn.expiresAt && (
                      <p className="mt-0.5 text-slate-500">
                        Token berlaku s/d:{" "}
                        {new Intl.DateTimeFormat("id-ID", {
                          dateStyle: "medium",
                          timeStyle: "short",
                        }).format(new Date(conn.expiresAt))}
                      </p>
                    )}
                  </div>
                ) : (
                  !envReady && (
                    <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
                      Isi <code>{p.envHint}</code> di Vercel / <code>.env.local</code> terlebih
                      dahulu.
                    </p>
                  )
                )}
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-2">
                <a
                  href={`/api/oauth/${p.id}/start`}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                    envReady
                      ? "bg-indigo-600 text-white hover:bg-indigo-700"
                      : "pointer-events-none bg-slate-200 text-slate-500"
                  }`}
                >
                  <Link2 className="h-3.5 w-3.5" />
                  {conn ? "Hubungkan Ulang" : "Connect Official OAuth"}
                </a>

                {p.id === "linkedin" && envReady && (
                  <a
                    href="/api/oauth/linkedin/start?org=1"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    title="Gunakan ini hanya jika app LinkedIn sudah lolos Community Management API"
                  >
                    Connect + Company Page
                  </a>
                )}

                {conn && (
                  <button
                    type="button"
                    onClick={() => handleDisconnect(p.id)}
                    className="inline-flex items-center gap-1 rounded-lg px-2.5 py-2 text-xs font-medium text-red-600 hover:bg-red-50"
                  >
                    <Unlink className="h-3.5 w-3.5" />
                    Putuskan
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Global Defaults Form */}
      <form
        onSubmit={handleSaveSettings}
        className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
      >
        <h2 className="text-base font-bold text-slate-900">Pengaturan Default Publikasi</h2>

        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">
              Default IG Collab Username
            </label>
            <input
              type="text"
              value={defaultIgCollab}
              onChange={(e) => setDefaultIgCollab(e.target.value)}
              placeholder="contoh: akun_pribadi_kamu (tanpa @)"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            />
            <p className="mt-1 text-xs text-slate-500">
              Otomatis diundang sebagai collaborator di setiap IG Reels Talent Up (akun pribadi tetap
              klik Accept di notif HP).
            </p>
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">
              Mode Upload TikTok
            </label>
            <select
              value={tiktokMode}
              onChange={(e) => setTiktokMode(e.target.value as TikTokMode)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            >
              <option value="DRAFT_INBOX">
                Draft / Inbox (Rekomendasi awal — masuk notif HP TikTok)
              </option>
              <option value="DIRECT_POST">
                Direct Post Publik (Hanya jika sudah lolos TikTok App Audit)
              </option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">
              Default Privacy YouTube Shorts
            </label>
            <select
              value={youtubePrivacy}
              onChange={(e) => setYoutubePrivacy(e.target.value as YouTubePrivacy)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            >
              <option value="public">Public (Otomatis pakai Native Schedule publishAt)</option>
              <option value="private">Private (Aman saat menunggu YouTube API Audit)</option>
              <option value="unlisted">Unlisted</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">
              Target Posting LinkedIn
            </label>
            <select
              value={linkedinTarget}
              onChange={(e) => setLinkedinTarget(e.target.value as LinkedInTargetType)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            >
              <option value="person">Profil Pribadi (Instant Approval)</option>
              <option value="organization">Company Page (Butuh Community Management API)</option>
            </select>

            {linkedinTarget === "organization" && (
              <input
                type="text"
                value={linkedinOrgUrn}
                onChange={(e) => setLinkedinOrgUrn(e.target.value)}
                placeholder="urn:li:organization:12345678"
                className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            )}
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-50"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Simpan Pengaturan
          </button>
        </div>
      </form>
    </div>
  );
}
