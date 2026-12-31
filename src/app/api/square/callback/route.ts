import { getSessionUser } from "@/lib/auth";
import { appUrl } from "@/lib/public-origin";
import {
  importSquareCatalog,
  refreshSquareProfile,
  squareBaseUrl,
  squareConfigured,
  squareRedirectUri,
  storeSquareTokens,
  syncSquareBookings,
} from "@/lib/square";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const settings = new URL(appUrl(request, "/settings"));
  const user = await getSessionUser();
  if (!user) {
    settings.pathname = "/login";
    return Response.redirect(settings);
  }
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const cookie = request.headers.get("cookie") ?? "";
  const expected = cookie.match(/(?:^|; )dbd_square_state=([^;]+)/)?.[1];
  if (!squareConfigured() || !code || !state || !expected || state !== expected) {
    settings.searchParams.set("square", "error");
    return Response.redirect(settings);
  }

  const tokenRes = await fetch(`${squareBaseUrl()}/oauth2/token`, {
    method: "POST",
    headers: { "content-type": "application/json", "Square-Version": "2026-12-16" },
    body: JSON.stringify({
      client_id: process.env.SQUARE_APPLICATION_ID!.trim(),
      client_secret: process.env.SQUARE_APPLICATION_SECRET!.trim(),
      code,
      grant_type: "authorization_code",
      redirect_uri: squareRedirectUri(request),
    }),
  });
  const tokens = (await tokenRes.json()) as {
    access_token?: string;
    refresh_token?: string;
    expires_at?: string;
    merchant_id?: string;
  };
  if (!tokens.access_token || !tokens.merchant_id) {
    settings.searchParams.set("square", "token");
    return Response.redirect(settings);
  }
  await storeSquareTokens({
    merchantId: tokens.merchant_id,
    accessToken: tokens.access_token,
    refreshToken: tokens.refresh_token,
    expiresAt: tokens.expires_at,
  });
  await refreshSquareProfile().catch(() => undefined);
  await importSquareCatalog().catch(() => undefined);
  await syncSquareBookings().catch(() => undefined);
  settings.searchParams.set("square", "connected");
  return Response.redirect(settings);
}
