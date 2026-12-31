import { requireApiUser } from "@/lib/auth";
import { pushAppointment } from "@/lib/calendar";
import { sql } from "@/lib/db";
import { json, readJson } from "@/lib/http";
import { newId } from "@/lib/ids";
import { listAppointments } from "@/lib/queries";
import { getSettings } from "@/lib/settings";
import { sendAppointmentMessage } from "@/lib/sms";
import { syncAppointmentToSquare } from "@/lib/square";
import { addDays, todayInTz, zonedLocalToUtc } from "@/lib/tz";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = await requireApiUser(request);
  if (user instanceof Response) return user;
  const settings = await getSettings();
  const url = new URL(request.url);
  const view = url.searchParams.get("view") ?? "day";
  const date = url.searchParams.get("date") || todayInTz(settings.timezone);
  const startDate = view === "week" ? date : date;
  const endDate = view === "week" ? addDays(date, 7) : addDays(date, 1);
  const from = zonedLocalToUtc(startDate, "00:00", settings.timezone).toISOString();
  const to = zonedLocalToUtc(endDate, "00:00", settings.timezone).toISOString();
  const appointments = await listAppointments(from, to);
  return json({ appointments, date, view, timezone: settings.timezone });
}

export async function POST(request: Request) {
  const user = await requireApiUser(request);
  if (user instanceof Response) return user;
  const body = await readJson<{
    clientId?: string;
    serviceIds?: string[];
    date?: string;
    time?: string;
    durationMinutes?: number;
    notes?: string;
  }>(request);
  if (!body.clientId || !body.date || !body.time) {
    return json({ error: "Client, date, and time are required" }, 400);
  }
  const settings = await getSettings();
  const client = await sql<{ name: string }>("select name from clients where id = $1", [body.clientId]);
  if (!client[0]) return json({ error: "Client not found" }, 404);
  const services = body.serviceIds?.length
    ? await sql<{ id: string; name: string; default_price_cents: number; duration_minutes: number }>(
        "select id, name, default_price_cents, duration_minutes from services where id = any($1::text[])",
        [body.serviceIds],
      )
    : [];
  const duration =
    body.durationMinutes ||
    services.reduce((sum, s) => sum + s.duration_minutes, 0) ||
    60;
  const start = zonedLocalToUtc(body.date, body.time, settings.timezone);
  const id = newId();
  const title = `${client[0].name}${services.length ? " · " + services.map((s) => s.name).join(", ") : ""}`;
  await sql(
    `insert into appointments (id, client_id, title, start_at, duration_minutes, notes, status, source)
     values ($1,$2,$3,$4,$5,$6,'scheduled','app')`,
    [id, body.clientId, title, start.toISOString(), duration, body.notes?.trim() ?? ""],
  );
  for (const service of services) {
    await sql(
      `insert into appointment_services (id, appointment_id, service_id, name, price_cents, duration_minutes)
       values ($1,$2,$3,$4,$5,$6)`,
      [newId(), id, service.id, service.name, service.default_price_cents, service.duration_minutes],
    );
  }
  await pushAppointment(id).catch(() => undefined);
  const square = await syncAppointmentToSquare(id, "create");
  const sms =
    square.status === "synced" ? { status: "square" } : await sendAppointmentMessage(id, "confirmation");
  return json({ id, sms, square });
}
