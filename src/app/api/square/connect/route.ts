import { requireApiUser } from "@/lib/auth";
import { newToken } from "@/lib/ids";
import { SQUARE_SCOPES, squareBaseUrl, squareConfigured, squareRedirectUri } from "@/lib/square";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = await requireApiUser(request);
  if (user instanceof Response) return user;
  if (!squareConfigured()) {
    return Response.redirect(new URL("/settings?square=dry-run", request.url));
  }
  const state = newToken(16);
  const url = new URL("/oauth2/authorize", squareBaseUrl());
  url.searchParams.set("client_id", process.env.SQUARE_APPLICATION_ID!.trim());
  url.searchParams.set("scope", SQUARE_SCOPES.join(" "));
  url.searchParams.set("session", "false");
  url.searchParams.set("state", state);
  url.searchParams.set("redirect_uri", squareRedirectUri(request));
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return new Response(null, {
    status: 302,
    headers: {
      location: url.toString(),
      "set-cookie": `dbd_square_state=${state}; Path=/; HttpOnly; SameSite=Lax; Max-Age=600${secure}`,
    },
  });
}
