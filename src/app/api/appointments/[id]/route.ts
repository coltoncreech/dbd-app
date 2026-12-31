import { requireApiUser } from "@/lib/auth";
import { pushAppointment } from "@/lib/calendar";
import { sql } from "@/lib/db";
import { json, readJson } from "@/lib/http";
import { newId } from "@/lib/ids";
import { getAppointment } from "@/lib/queries";
import { getSettings } from "@/lib/settings";
import { sendAppointmentMessage } from "@/lib/sms";
import { syncAppointmentToSquare } from "@/lib/square";
import { zonedLocalToUtc } from "@/lib/tz";

export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireApiUser(request);
  if (user instanceof Response) return user;
  const { id } = await context.params;
  const appointment = await getAppointment(id);
  if (!appointment) return json({ error: "Not found" }, 404);
  return json({ appointment });
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireApiUser(request);
  if (user instanceof Response) return user;
  const { id } = await context.params;
  const current = await getAppointment(id);
  if (!current) return json({ error: "Not found" }, 404);
  const body = await readJson<{
    clientId?: string | null;
    date?: string;
    time?: string;
    durationMinutes?: number;
    notes?: string;
    status?: string;
    serviceIds?: string[];
  }>(request);
  const settings = await getSettings();
  let startAt = current.start_at;
  let rescheduled = false;
  if (body.date && body.time) {
    startAt = zonedLocalToUtc(body.date, body.time, settings.timezone).toISOString();
    rescheduled = startAt !== new Date(current.start_at).toISOString();
  }
  await sql(
    `update appointments set
       client_id = coalesce($1, client_id),
       start_at = $2,
       duration_minutes = coalesce($3, duration_minutes),
       notes = coalesce($4, notes),
       status = coalesce($5, status),
       confirmation_status = case when $6 then 'pending' else confirmation_status end,
       updated_at = now()
     where id = $7`,
    [
      body.clientId === undefined ? null : body.clientId,
      startAt,
      body.durationMinutes ?? null,
      body.notes ?? null,
      body.status ?? null,
      rescheduled,
      id,
    ],
  );
  if (body.clientId) {
    const client = await sql<{ name: string }>("select name from clients where id = $1", [body.clientId]);
    if (client[0]) {
      await sql("update appointments set title = $1, source = 'app' where id = $2", [
        `${client[0].name} · ${current.services.map((s) => s.name).join(", ") || current.title}`,
        id,
      ]);
    }
  }
  if (body.serviceIds) {
    await sql("delete from appointment_services where appointment_id = $1", [id]);
    const services = await sql<{ id: string; name: string; default_price_cents: number; duration_minutes: number }>(
      "select id, name, default_price_cents, duration_minutes from services where id = any($1::text[])",
      [body.serviceIds],
    );
    for (const service of services) {
      await sql(
        `insert into appointment_services (id, appointment_id, service_id, name, price_cents, duration_minutes)
         values ($1,$2,$3,$4,$5,$6)`,
        [newId(), id, service.id, service.name, service.default_price_cents, service.duration_minutes],
      );
    }
  }
  await pushAppointment(id).catch(() => undefined);
  let square = null;
  let sms = null;
  if (body.status === "cancelled") {
    square = await syncAppointmentToSquare(id, "cancel");
    if (square.status !== "synced") sms = await sendAppointmentMessage(id, "cancel");
  } else if (rescheduled || body.serviceIds) {
    square = await syncAppointmentToSquare(id, "update");
    if (rescheduled && square.status !== "synced") sms = await sendAppointmentMessage(id, "reschedule");
  } else if (body.clientId && !current.client_id) {
    square = await syncAppointmentToSquare(id, "create");
    if (square.status !== "synced") sms = await sendAppointmentMessage(id, "confirmation");
  }
  return json({ ok: true, sms, square });
}
