import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const PUBLIC = [
  "/login",
  "/api/auth/google",
  "/api/auth/callback",
  "/api/auth/demo",
  "/api/auth/status",
  "/api/twilio/inbound",
  "/api/square/callback",
  "/api/cron/reminders",
  "/manifest.webmanifest",
  "/sw.js",
  "/icon-192.png",
  "/icon-512.png",
  "/apple-touch-icon.png",
  "/og.jpg",
];

function withNoStore(response: NextResponse, pathname: string): NextResponse {
  if (
    pathname === "/login" ||
    pathname === "/api/auth/status" ||
    pathname === "/api/auth/google" ||
    pathname === "/api/auth/callback" ||
    pathname === "/sw.js"
  ) {
    response.headers.set("Cache-Control", "private, no-store, max-age=0");
  }
  return response;
}

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (
    pathname.startsWith("/_next") ||
    pathname.startsWith("/favicon") ||
    PUBLIC.some((path) => pathname === path || pathname.startsWith(path + "/"))
  ) {
    return withNoStore(NextResponse.next(), pathname);
  }
  const session = request.cookies.get("dbd_session")?.value;
  if (!session) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "Sign in required" }, { status: 401 });
    }
    const login = new URL("/login", request.url);
    return NextResponse.redirect(login);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image).*)"],
};
