import { createSession, emailAllowed, sessionCookie } from "@/lib/auth";
import { storeGoogleTokens } from "@/lib/calendar";
import { googleConfigured } from "@/lib/settings";
import { googleRedirectUri } from "@/lib/google";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const cookie = request.headers.get("cookie") ?? "";
  const expected = cookie.match(/(?:^|; )dbd_oauth_state=([^;]+)/)?.[1];
  const login = new URL("/login", request.url);

  if (!googleConfigured() || !code || !state || !expected || state !== expected) {
    login.searchParams.set("error", "oauth");
    return Response.redirect(login);
  }

  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_CLIENT_ID!.trim(),
      client_secret: process.env.GOOGLE_CLIENT_SECRET!.trim(),
      redirect_uri: googleRedirectUri(request),
      grant_type: "authorization_code",
    }),
  });
  const tokens = (await tokenRes.json()) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
  };
  if (!tokens.access_token) {
    login.searchParams.set("error", "token");
    return Response.redirect(login);
  }

  const profileRes = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
    headers: { authorization: `Bearer ${tokens.access_token}` },
  });
  const profile = (await profileRes.json()) as { email?: string; name?: string };
  const email = profile.email?.toLowerCase() ?? "";
  if (!email || !(await emailAllowed(email))) {
    login.searchParams.set("error", "allowlist");
    return Response.redirect(login);
  }

  await storeGoogleTokens({
    email,
    accessToken: tokens.access_token,
    refreshToken: tokens.refresh_token,
    expiresIn: tokens.expires_in,
  });
  const session = await createSession(email, profile.name || email, false);
  const home = new URL("/", request.url);
  return new Response(null, {
    status: 302,
    headers: {
      location: home.toString(),
      "set-cookie": sessionCookie(session),
    },
  });
}
