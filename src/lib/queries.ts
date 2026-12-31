import { sql } from "./db";

export type AppointmentView = {
  id: string;
  client_id: string | null;
  client_name: string | null;
  client_phone: string | null;
  title: string;
  start_at: string;
  duration_minutes: number;
  notes: string;
  status: string;
  confirmation_status: string;
  source: string;
  imported_history: boolean;
  google_event_id: string | null;
  square_booking_id: string | null;
  square_created_by_app: boolean;
  square_sync_status: string;
  square_sync_error: string;
  services: Array<{ id: string; service_id: string | null; name: string; price_cents: number; duration_minutes: number }>;
  checked_out: boolean;
};

export async function listAppointments(fromIso: string, toIso: string): Promise<AppointmentView[]> {
  const rows = await sql<Omit<AppointmentView, "services" | "checked_out"> & { checked_out: boolean }>(
    `select a.id, a.client_id, c.name as client_name, c.phone as client_phone, a.title, a.start_at,
            a.duration_minutes, a.notes, a.status, a.confirmation_status, a.source, a.imported_history,
            a.google_event_id, a.square_booking_id, a.square_created_by_app, a.square_sync_status, a.square_sync_error,
            exists(select 1 from income i where i.appointment_id = a.id) as checked_out
     from appointments a
     left join clients c on c.id = a.client_id
     where a.start_at >= $1 and a.start_at < $2
     order by a.start_at asc`,
    [fromIso, toIso],
  );
  return attachServices(rows);
}

export async function getAppointment(id: string): Promise<AppointmentView | null> {
  const rows = await sql<Omit<AppointmentView, "services" | "checked_out"> & { checked_out: boolean }>(
    `select a.id, a.client_id, c.name as client_name, c.phone as client_phone, a.title, a.start_at,
            a.duration_minutes, a.notes, a.status, a.confirmation_status, a.source, a.imported_history,
            a.google_event_id, a.square_booking_id, a.square_created_by_app, a.square_sync_status, a.square_sync_error,
            exists(select 1 from income i where i.appointment_id = a.id) as checked_out
     from appointments a
     left join clients c on c.id = a.client_id
     where a.id = $1`,
    [id],
  );
  if (!rows[0]) return null;
  const [full] = await attachServices(rows);
  return full;
}

async function attachServices(
  rows: Array<Omit<AppointmentView, "services">>,
): Promise<AppointmentView[]> {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const services = await sql<{
    id: string;
    appointment_id: string;
    service_id: string | null;
    name: string;
    price_cents: number;
    duration_minutes: number;
  }>(
    `select id, appointment_id, service_id, name, price_cents, duration_minutes
     from appointment_services where appointment_id = any($1::text[])`,
    [ids],
  );
  return rows.map((row) => ({
    ...row,
    services: services.filter((s) => s.appointment_id === row.id),
  }));
}

export async function clientStats(clientId: string): Promise<{ visits: number; spend_cents: number }> {
  const visits = await sql<{ n: string }>(
    `select count(*)::text as n from appointments
     where client_id = $1 and status in ('completed', 'confirmed', 'scheduled')`,
    [clientId],
  );
  const spend = await sql<{ n: string }>(
    `select coalesce(sum(price_cents - discount_cents + tip_cents), 0)::text as n
     from income where client_id = $1`,
    [clientId],
  );
  return { visits: Number(visits[0]?.n ?? 0), spend_cents: Number(spend[0]?.n ?? 0) };
}
