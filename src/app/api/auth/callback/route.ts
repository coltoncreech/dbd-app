import { createSession, emailAllowed, sessionCookie } from "@/lib/auth";
import { ensureStudioCalendar, storeGoogleTokens } from "@/lib/calendar";
import { decryptSecret } from "@/lib/crypto";
import { sql } from "@/lib/db";
import { googleConfigured } from "@/lib/settings";
import { googleClientId, googleClientSecret, googleRedirectUri, oauthCookie, safeEqual } from "@/lib/google";
import { appUrl } from "@/lib/public-origin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: Request) {
  const url = new URL(request.url);
  const googleError = url.searchParams.get("error");
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const cookie = request.headers.get("cookie") ?? "";
  const cookieState = cookieValue(cookie, "dbd_oauth_state");
  const cookieVerifier = cookieValue(cookie, "dbd_oauth_verifier");
  const login = new URL(appUrl(request, "/login"));

  if (googleError) {
    return fail(login, googleError === "access_denied" ? "denied" : "google");
  }
  if (!googleConfigured()) return fail(login, "not_configured");
  if (!code) return fail(login, "missing_code");
  if (!state) return fail(login, "missing_state");

  let stored: string | "expired" | "" = "";
  try {
    stored = await takeStoredVerifier(state);
  } catch {
    console.info("Google callback could not read stored sign-in state");
    stored = "";
  }
  if (stored === "expired") return fail(login, "state_expired");
  if (cookieState && !safeEqual(state, cookieState)) return fail(login, "state_mismatch");
  const verifier = stored || cookieVerifier;
  if (!verifier) {
    console.info("Google callback missing sign-in state", {
      hasStateCookie: Boolean(cookieState),
      hasVerifierCookie: Boolean(cookieVerifier),
    });
    return fail(login, cookieState ? "verifier_missing" : "state_missing");
  }

  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: googleClientId(),
      client_secret: googleClientSecret(),
      redirect_uri: googleRedirectUri(request),
      grant_type: "authorization_code",
      code_verifier: verifier,
    }),
  });
  const tokens = (await tokenRes.json()) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    scope?: string;
    error?: string;
  };
  if (!tokens.access_token) {
    const reason = tokenReason(tokens.error);
    console.info("Google callback token exchange failed", reason);
    return fail(login, reason);
  }
  const scopes = tokens.scope || (await grantedScopes(tokens.access_token));

  const profileRes = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
    headers: { authorization: `Bearer ${tokens.access_token}` },
  });
  const profile = (await profileRes.json()) as { email?: string; name?: string };
  const email = profile.email?.toLowerCase() ?? "";
  if (!email) return fail(login, "profile");
  if (!(await emailAllowed(email))) return fail(login, "allowlist");

  try {
    await storeGoogleTokens({
      email,
      accessToken: tokens.access_token,
      refreshToken: tokens.refresh_token,
      expiresIn: tokens.expires_in,
      scopes,
    });
    await ensureStudioCalendar().catch(async (error: unknown) => {
      const message = error instanceof Error ? error.message : "Could not create the Done by Darcee calendar";
      await sql("update google_accounts set last_sync_error = $1 where email = $2", [message, email]);
    });
    const session = await createSession(email, profile.name || email, false);
    const home = new URL(appUrl(request, "/"));
    const headers = new Headers({
      location: home.toString(),
      "cache-control": "private, no-store, max-age=0",
    });
    headers.append("set-cookie", sessionCookie(session));
    headers.append("set-cookie", oauthCookie("dbd_oauth_state", "", 0));
    headers.append("set-cookie", oauthCookie("dbd_oauth_verifier", "", 0));
    return new Response(null, { status: 302, headers });
  } catch {
    console.info("Google callback could not finish the studio session");
    return fail(login, "session");
  }
}

async function takeStoredVerifier(state: string): Promise<string | "expired" | ""> {
  const rows = await sql<{ verifier_enc: string; expires_at: string }>(
    "select verifier_enc, expires_at from google_oauth_states where state = $1",
    [state],
  );
  const row = rows[0];
  if (!row) return "";
  await sql("delete from google_oauth_states where state = $1", [state]);
  if (new Date(row.expires_at).getTime() < Date.now()) return "expired";
  try {
    return await decryptSecret(row.verifier_enc);
  } catch {
    return "";
  }
}

function tokenReason(error: string | undefined): string {
  if (error === "invalid_client") return "token_client";
  if (error === "invalid_grant") return "token_grant";
  if (error === "redirect_uri_mismatch") return "token_redirect";
  return "token";
}

function fail(login: URL, reason: string): Response {
  console.info("Google callback failed", reason);
  login.searchParams.set("error", reason);
  const headers = new Headers({
    location: login.toString(),
    "cache-control": "private, no-store, max-age=0",
  });
  headers.append("set-cookie", oauthCookie("dbd_oauth_state", "", 0));
  headers.append("set-cookie", oauthCookie("dbd_oauth_verifier", "", 0));
  return new Response(null, { status: 302, headers });
}

function cookieValue(cookie: string, name: string): string | undefined {
  const match = cookie.match(new RegExp(`(?:^|; )${name}=([^;]+)`));
  return match?.[1];
}

async function grantedScopes(accessToken: string): Promise<string> {
  const response = await fetch(
    `https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(accessToken)}`,
  );
  const json = (await response.json()) as { scope?: string };
  return json.scope ?? "";
}
