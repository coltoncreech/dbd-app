import { requireIdentity } from "../../../../../cursor/identity";
import { createSession, isSafeMutation, sessionCookie } from "@/lib/auth";
import { sql } from "@/lib/db";
import { json } from "@/lib/http";
import { googleConfigured } from "@/lib/settings";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const identity = await requireIdentity(request);
  if (identity instanceof Response) return identity;
  if (identity.kind !== "person") {
    return json({ error: "Demo sign-in is only available to a signed-in person." }, 403);
  }
  if (!isSafeMutation(request)) {
    return json({ error: "Blocked cross-site request" }, 403);
  }
  if (googleConfigured()) {
    return json({ error: "Demo sign-in is off once Google sign-in is configured." }, 400);
  }

  const existing = await sql<{ id: string }>(
    `select id from sessions
     where is_demo = true and email = $1 and expires_at > now()
     order by created_at desc limit 1`,
    ["demo@donebydarcee.local"],
  );
  const id = existing[0]?.id ?? (await createSession("demo@donebydarcee.local", "Darcee", true));
  return new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers: {
      "content-type": "application/json",
      "cache-control": "private, no-store",
      "set-cookie": sessionCookie(id),
    },
  });
}
