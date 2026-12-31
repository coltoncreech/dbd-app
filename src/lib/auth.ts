import { cookies } from "next/headers";
import { sql } from "./db";
import { newToken } from "./ids";
import { allowedEmailSet, googleConfigured } from "./settings";

export const SESSION_COOKIE = "dbd_session";
const SESSION_DAYS = 30;

export type SessionUser = {
  id: string;
  email: string;
  name: string;
  isDemo: boolean;
};

export async function createSession(email: string, name: string, isDemo: boolean): Promise<string> {
  const id = newToken(32);
  const expires = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  await sql(
    "insert into sessions (id, email, name, is_demo, expires_at) values ($1, $2, $3, $4, $5)",
    [id, email.toLowerCase(), name, isDemo, expires.toISOString()],
  );
  return id;
}

export async function destroySession(id: string): Promise<void> {
  await sql("delete from sessions where id = $1", [id]);
}

export async function readSession(id: string | undefined): Promise<SessionUser | null> {
  if (!id) return null;
  const rows = await sql<{
    id: string;
    email: string;
    name: string;
    is_demo: boolean;
    expires_at: string;
  }>("select id, email, name, is_demo, expires_at from sessions where id = $1", [id]);
  const row = rows[0];
  if (!row) return null;
  if (new Date(row.expires_at).getTime() < Date.now()) {
    await destroySession(id);
    return null;
  }
  if (!row.is_demo && googleConfigured()) {
    const allowed = await allowedEmailSet();
    if (allowed.size > 0 && !allowed.has(row.email.toLowerCase())) return null;
  }
  return { id: row.id, email: row.email, name: row.name, isDemo: row.is_demo };
}

export async function getSessionUser(): Promise<SessionUser | null> {
  const jar = await cookies();
  return readSession(jar.get(SESSION_COOKIE)?.value);
}

export function sessionCookie(id: string): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${SESSION_COOKIE}=${id}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}${secure}`;
}

export function clearSessionCookie(): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`;
}

export async function requireApiUser(request: Request): Promise<SessionUser | Response> {
  const cookie = request.headers.get("cookie") ?? "";
  const match = cookie.match(new RegExp(`(?:^|; )${SESSION_COOKIE}=([^;]+)`));
  const user = await readSession(match?.[1]);
  if (!user) {
    return Response.json({ error: "Sign in required" }, { status: 401 });
  }
  if (!isSafeMutation(request)) {
    return Response.json({ error: "Blocked cross-site request" }, { status: 403 });
  }
  return user;
}

export function isSafeMutation(request: Request): boolean {
  const method = request.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return true;
  const site = request.headers.get("sec-fetch-site");
  if (site) return site === "same-origin" || site === "none";
  const origin = request.headers.get("origin");
  return Boolean(origin && origin !== "null");
}

export async function emailAllowed(email: string): Promise<boolean> {
  const allowed = await allowedEmailSet();
  if (allowed.size === 0) return false;
  return allowed.has(email.trim().toLowerCase());
}
