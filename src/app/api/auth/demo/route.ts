import { createSession, sessionCookie } from "@/lib/auth";
import { json } from "@/lib/http";
import { googleConfigured } from "@/lib/settings";

export const dynamic = "force-dynamic";

export async function POST() {
  if (googleConfigured()) {
    return json({ error: "Demo sign-in is off once Google sign-in is configured." }, 400);
  }
  const id = await createSession("demo@donebydarcee.local", "Darcee", true);
  return new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers: {
      "content-type": "application/json",
      "cache-control": "private, no-store",
      "set-cookie": sessionCookie(id),
    },
  });
}
