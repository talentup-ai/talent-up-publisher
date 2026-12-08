import crypto from "crypto";
import { cookies } from "next/headers";
import { timingSafeEqualStr } from "./crypto";

export const SESSION_COOKIE_NAME = "tu_session";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 14; // 14 hari

function getSigningSecret(): string {
  return process.env.ENCRYPTION_KEY || process.env.APP_PASSWORD || "dev-fallback-secret";
}

function signPayload(payload: string): string {
  return crypto.createHmac("sha256", getSigningSecret()).update(payload).digest("hex");
}

export function createSessionToken(): string {
  const expiresAt = Date.now() + SESSION_TTL_SECONDS * 1000;
  const payload = `admin.${expiresAt}`;
  const sig = signPayload(payload);
  return `${payload}.${sig}`;
}

export function verifySessionToken(token: string | undefined): boolean {
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  const [user, expStr, sig] = parts;
  if (user !== "admin") return false;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || Date.now() > exp) return false;
  const expected = signPayload(`${user}.${expStr}`);
  return timingSafeEqualStr(sig, expected);
}

export async function isAuthenticated(): Promise<boolean> {
  // Jika APP_PASSWORD tidak diset saat dev lokal, tetap izinkan hanya di development
  if (!process.env.APP_PASSWORD && process.env.NODE_ENV === "development") {
    return true;
  }
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  return verifySessionToken(token);
}

export function verifyAppPassword(input: string): boolean {
  const expected = process.env.APP_PASSWORD;
  if (!expected) return process.env.NODE_ENV === "development";
  return timingSafeEqualStr(input, expected);
}

export function verifyCronSecret(authHeader: string | null): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret || !authHeader) return false;
  const expected = `Bearer ${secret}`;
  return timingSafeEqualStr(authHeader, expected);
}
