import { requireApiUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import { json, readJson } from "@/lib/http";
import { newId } from "@/lib/ids";
import { normalizePhone } from "@/lib/phone";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = await requireApiUser(request);
  if (user instanceof Response) return user;
  const q = new URL(request.url).searchParams.get("q")?.trim() ?? "";
  const rows = await sql(
    `select c.*,
            (select count(*) from appointments a where a.client_id = c.id and a.status <> 'cancelled') as visits,
            (select coalesce(sum(price_cents - discount_cents + tip_cents), 0) from income i where i.client_id = c.id) as spend_cents
     from clients c
     where $1 = '' or c.name ilike '%' || $1 || '%' or c.phone ilike '%' || $1 || '%' or c.email ilike '%' || $1 || '%'
     order by c.name`,
    [q],
  );
  return json({ clients: rows });
}

export async function POST(request: Request) {
  const user = await requireApiUser(request);
  if (user instanceof Response) return user;
  const body = await readJson<{
    name?: string;
    phone?: string;
    email?: string;
    notes?: string;
    smsConsent?: boolean;
  }>(request);
  const name = body.name?.trim() ?? "";
  if (!name) return json({ error: "Name is required" }, 400);
  const phone = normalizePhone(body.phone);
  if (phone) {
    const existing = await sql("select id from clients where phone = $1", [phone]);
    if (existing[0]) return json({ error: "A client with that phone already exists" }, 409);
  }
  const id = newId();
  await sql(
    `insert into clients (id, name, phone, email, notes, sms_consent, sms_consent_at)
     values ($1,$2,$3,$4,$5,$6,$7)`,
    [
      id,
      name,
      phone,
      body.email?.trim() ?? "",
      body.notes?.trim() ?? "",
      Boolean(body.smsConsent),
      body.smsConsent ? new Date().toISOString() : null,
    ],
  );
  return json({ id });
}
