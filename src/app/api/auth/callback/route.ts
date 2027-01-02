import { createSession, emailAllowed, sessionCookie } from "@/lib/auth";
import { ensureStudioCalendar, storeGoogleTokens } from "@/lib/calendar";
import { sql } from "@/lib/db";
import { googleConfigured } from "@/lib/settings";
import { googleClientId, googleClientSecret, googleRedirectUri, oauthCookie, safeEqual } from "@/lib/google";
import { appUrl } from "@/lib/public-origin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const cookie = request.headers.get("cookie") ?? "";
  const expected = cookieValue(cookie, "dbd_oauth_state");
  const verifier = cookieValue(cookie, "dbd_oauth_verifier");
  const login = new URL(appUrl(request, "/login"));

  if (
    !googleConfigured() ||
    !code ||
    !state ||
    !expected ||
    !verifier ||
    !safeEqual(state, expected)
  ) {
    login.searchParams.set("error", "oauth");
    return redirectClearingOauth(login);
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
  };
  if (!tokens.access_token) {
    login.searchParams.set("error", "token");
    return redirectClearingOauth(login);
  }
  const scopes = tokens.scope || (await grantedScopes(tokens.access_token));

  const profileRes = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
    headers: { authorization: `Bearer ${tokens.access_token}` },
  });
  const profile = (await profileRes.json()) as { email?: string; name?: string };
  const email = profile.email?.toLowerCase() ?? "";
  if (!email || !(await emailAllowed(email))) {
    login.searchParams.set("error", "allowlist");
    return redirectClearingOauth(login);
  }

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
}

function cookieValue(cookie: string, name: string): string | undefined {
  const match = cookie.match(new RegExp(`(?:^|; )${name}=([^;]+)`));
  return match?.[1];
}

function redirectClearingOauth(location: URL): Response {
  const headers = new Headers({
    location: location.toString(),
    "cache-control": "private, no-store, max-age=0",
  });
  headers.append("set-cookie", oauthCookie("dbd_oauth_state", "", 0));
  headers.append("set-cookie", oauthCookie("dbd_oauth_verifier", "", 0));
  return new Response(null, { status: 302, headers });
}

async function grantedScopes(accessToken: string): Promise<string> {
  const response = await fetch(
    `https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(accessToken)}`,
  );
  const json = (await response.json()) as { scope?: string };
  return json.scope ?? "";
}
