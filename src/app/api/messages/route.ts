import { requireApiUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import { json } from "@/lib/http";
import { twilioConfigured } from "@/lib/settings";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = await requireApiUser(request);
  if (user instanceof Response) return user;
  const messages = await sql(
    `select m.*, c.name as client_name
     from message_log m
     left join clients c on c.id = m.client_id
     order by m.created_at desc
     limit 100`,
  );
  return json({ messages, mode: twilioConfigured() ? "live" : "dry-run" });
}
