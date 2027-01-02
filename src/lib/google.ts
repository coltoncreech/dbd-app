import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { appUrl } from "./public-origin";

export const PUBLISHED_GOOGLE_REDIRECT_URI = "https://coltoncreech.github.io/dbd-auth/google/callback/";
export const APP_GOOGLE_CALLBACK = "https://done-by-darcee.apps.grok.bot/api/auth/callback";

export const STUDIO_CALENDAR_SCOPE = "https://www.googleapis.com/auth/calendar.app.created";
export const CALENDAR_LIST_SCOPE = "https://www.googleapis.com/auth/calendar.calendarlist.readonly";
export const CALENDAR_EVENTS_READ_SCOPE = "https://www.googleapis.com/auth/calendar.events.readonly";

export const PERSONAL_READ_SCOPES = [CALENDAR_LIST_SCOPE, CALENDAR_EVENTS_READ_SCOPE] as const;

export const GOOGLE_SCOPES = [
  "openid",
  "email",
  "profile",
  STUDIO_CALENDAR_SCOPE,
  CALENDAR_LIST_SCOPE,
  CALENDAR_EVENTS_READ_SCOPE,
] as const;

export function plainSecret(raw: string | undefined): string {
  if (typeof raw !== "string") return "";
  let value = raw.replace(/^\uFEFF/, "").trim();
  value = value.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").trim();
  if (
    (value.startsWith('"') && value.endsWith('"') && value.length >= 2) ||
    (value.startsWith("'") && value.endsWith("'") && value.length >= 2)
  ) {
    value = value.slice(1, -1).trim();
  }
  return value;
}

function readSecret(name: "GOOGLE_CLIENT_ID" | "GOOGLE_CLIENT_SECRET" | "GOOGLE_REDIRECT_URI"): string {
  return plainSecret(process.env[name]).replace(/\s+/g, "");
}

export function googleClientId(): string {
  return readSecret("GOOGLE_CLIENT_ID");
}

export function googleClientSecret(): string {
  return readSecret("GOOGLE_CLIENT_SECRET");
}

export function googleClientIdPrefix(): string {
  return googleClientId().slice(0, 13);
}

export function googleRedirectUri(request: Request): string {
  const configured = readSecret("GOOGLE_REDIRECT_URI");
  if (configured) return configured;
  if (process.env.CURSOR_APP_ID?.trim()) return PUBLISHED_GOOGLE_REDIRECT_URI;
  return appUrl(request, "/api/auth/callback");
}

export function newPkceVerifier(): string {
  return randomBytes(32).toString("base64url");
}

export function pkceChallenge(verifier: string): string {
  return createHash("sha256").update(verifier).digest("base64url");
}

export function safeEqual(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function oauthCookie(name: string, value: string, maxAge: number): string {
  const secure =
    process.env.NODE_ENV === "production" || Boolean(process.env.CURSOR_APP_ID?.trim()) ? "; Secure" : "";
  return `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

export function hasPersonalReadScopes(granted: string | null | undefined): boolean {
  const scopes = new Set((granted ?? "").split(/\s+/).filter(Boolean));
  return PERSONAL_READ_SCOPES.every((scope) => scopes.has(scope));
}
