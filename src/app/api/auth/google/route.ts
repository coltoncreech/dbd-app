import { encryptSecret } from "@/lib/crypto";
import { sql } from "@/lib/db";
import { GOOGLE_SCOPES, googleClientId, googleClientIdPrefix, googleRedirectUri, newPkceVerifier, oauthCookie, pkceChallenge } from "@/lib/google";
import { newToken } from "@/lib/ids";
import { googleConfigured } from "@/lib/settings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: Request) {
  if (!googleConfigured()) {
    return Response.redirect(new URL("/login?error=google", request.url));
  }
  const state = newToken(16);
  const verifier = newPkceVerifier();
  const redirectUri = googleRedirectUri(request);
  try {
    await sql("delete from google_oauth_states where expires_at < now()");
    await sql(
      "insert into google_oauth_states (state, verifier_enc, expires_at) values ($1, $2, now() + interval '10 minutes')",
      [state, await encryptSecret(verifier)],
    );
  } catch {
    console.info("Google authorize could not store sign-in state");
    return Response.redirect(new URL("/login?error=state_store", request.url));
  }
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", googleClientId());
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", GOOGLE_SCOPES.join(" "));
  url.searchParams.set("access_type", "offline");
  url.searchParams.set("include_granted_scopes", "true");
  url.searchParams.set("prompt", "select_account consent");
  url.searchParams.set("state", state);
  url.searchParams.set("code_challenge", pkceChallenge(verifier));
  url.searchParams.set("code_challenge_method", "S256");
  console.info(`Google authorize client prefix ${googleClientIdPrefix()}`);
  const headers = new Headers({
    location: url.toString(),
    "cache-control": "private, no-store, max-age=0",
    pragma: "no-cache",
  });
  headers.append("set-cookie", oauthCookie("dbd_oauth_state", state, 600));
  headers.append("set-cookie", oauthCookie("dbd_oauth_verifier", verifier, 600));
  return new Response(null, { status: 302, headers });
}
