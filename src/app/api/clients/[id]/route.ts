import { requireApiUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import { json, readJson } from "@/lib/http";
import { normalizePhone } from "@/lib/phone";
import { clientStats } from "@/lib/queries";

export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireApiUser(request);
  if (user instanceof Response) return user;
  const { id } = await context.params;
  const clients = await sql("select * from clients where id = $1", [id]);
  if (!clients[0]) return json({ error: "Not found" }, 404);
  const stats = await clientStats(id);
  const visits = await sql(
    `select a.id, a.title, a.start_at, a.status, a.duration_minutes,
            (select coalesce(sum(price_cents - discount_cents + tip_cents),0) from income i where i.appointment_id = a.id) as spend_cents
     from appointments a where a.client_id = $1 order by a.start_at desc`,
    [id],
  );
  const messages = await sql(
    `select id, direction, kind, body, status, created_at
     from message_log where client_id = $1 order by created_at desc limit 50`,
    [id],
  );
  const credit = await sql(
    "select id, delta_cents, note, created_at from credit_ledger where client_id = $1 order by created_at desc",
    [id],
  );
  return json({ client: clients[0], stats, visits, messages, credit });
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireApiUser(request);
  if (user instanceof Response) return user;
  const { id } = await context.params;
  const body = await readJson<{
    name?: string;
    phone?: string;
    email?: string;
    notes?: string;
    smsConsent?: boolean;
    smsOptOut?: boolean;
  }>(request);
  const current = await sql<{ sms_consent: boolean }>("select sms_consent from clients where id = $1", [id]);
  if (!current[0]) return json({ error: "Not found" }, 404);
  const phone = body.phone != null ? normalizePhone(body.phone) : null;
  await sql(
    `update clients set
       name = coalesce($1, name),
       phone = coalesce($2, phone),
       email = coalesce($3, email),
       notes = coalesce($4, notes),
       sms_consent = coalesce($5, sms_consent),
       sms_consent_at = case when $5 = true and sms_consent = false then now() else sms_consent_at end,
       sms_opt_out = coalesce($6, sms_opt_out),
       sms_opt_out_at = case when $6 = true then now() when $6 = false then null else sms_opt_out_at end,
       updated_at = now()
     where id = $7`,
    [
      body.name?.trim() ?? null,
      phone,
      body.email?.trim() ?? null,
      body.notes ?? null,
      body.smsConsent ?? null,
      body.smsOptOut ?? null,
      id,
    ],
  );
  return json({ ok: true });
}
