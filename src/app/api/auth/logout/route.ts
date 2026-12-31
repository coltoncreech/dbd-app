import { clearSessionCookie, destroySession, isSafeMutation, SESSION_COOKIE } from "@/lib/auth";
import { json } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!isSafeMutation(request)) {
    return json({ error: "Blocked cross-site request" }, 403);
  }
  const cookie = request.headers.get("cookie") ?? "";
  const match = cookie.match(new RegExp(`(?:^|; )${SESSION_COOKIE}=([^;]+)`));
  if (match?.[1]) await destroySession(match[1]);
  return new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers: {
      "content-type": "application/json",
      "set-cookie": clearSessionCookie(),
    },
  });
}

export async function GET() {
  return json({ ok: true });
}
