import { createHmac, timingSafeEqual } from "node:crypto";
import { sql } from "./db";
import { newId } from "./ids";
import { normalizePhone } from "./phone";
import { getSettings, twilioConfigured } from "./settings";
import { renderTemplate } from "./templates";

export type MessageKind = "confirmation" | "reschedule" | "cancel" | "reminder";

type ClientRow = {
  id: string;
  name: string;
  phone: string;
  sms_consent: boolean;
  sms_opt_out: boolean;
};

type AppointmentRow = {
  id: string;
  client_id: string | null;
  start_at: string;
  status: string;
  title: string;
};

export async function sendAppointmentMessage(
  appointmentId: string,
  kind: MessageKind,
): Promise<{ status: string; body?: string }> {
  const appts = await sql<AppointmentRow>(
    "select id, client_id, start_at, status, title from appointments where id = $1",
    [appointmentId],
  );
  const appt = appts[0];
  if (!appt) return { status: "missing" };
  const settingsForRoute = await getSettings();
  if (!settingsForRoute.twilioBackupEnabled) {
    return { status: "skipped_square_primary" };
  }
  if (!appt.client_id) {
    await logSkip(null, appointmentId, kind, "skipped_unlinked", "Unlinked calendar event");
    return { status: "skipped_unlinked" };
  }
  const clients = await sql<ClientRow>(
    "select id, name, phone, sms_consent, sms_opt_out from clients where id = $1",
    [appt.client_id],
  );
  const client = clients[0];
  if (!client) return { status: "missing_client" };
  if (!client.sms_consent) {
    await logSkip(client.id, appointmentId, kind, "skipped_no_consent", "Client has not consented to texts");
    return { status: "skipped_no_consent" };
  }
  if (client.sms_opt_out) {
    await logSkip(client.id, appointmentId, kind, "skipped_opt_out", "Client opted out");
    return { status: "skipped_opt_out" };
  }
  const phone = normalizePhone(client.phone);
  if (!phone) {
    await logSkip(client.id, appointmentId, kind, "skipped_no_phone", "No phone number");
    return { status: "skipped_no_phone" };
  }

  const settings = await getSettings();
  const services = await sql<{ name: string }>(
    "select name from appointment_services where appointment_id = $1 order by name",
    [appointmentId],
  );
  const template =
    kind === "confirmation"
      ? settings.templateConfirmation
      : kind === "reschedule"
        ? settings.templateReschedule
        : kind === "cancel"
          ? settings.templateCancel
          : settings.templateReminder;
  const body = renderTemplate(template, {
    clientName: client.name,
    services: services.map((s) => s.name).join(", ") || appt.title,
    startAt: new Date(appt.start_at),
    timeZone: settings.timezone,
  });
  const idempotency =
    kind === "reminder" || kind === "reschedule"
      ? `${kind}:${appointmentId}:${new Date(appt.start_at).toISOString()}`
      : `${kind}:${appointmentId}`;

  const existing = await sql<{ id: string }>(
    "select id from message_log where idempotency_key = $1",
    [idempotency],
  );
  if (existing[0]) return { status: "duplicate", body };

  if (!twilioConfigured()) {
    await sql(
      `insert into message_log
        (id, client_id, appointment_id, direction, kind, body, to_phone, status, idempotency_key)
       values ($1,$2,$3,'outbound',$4,$5,$6,'dry_run',$7)`,
      [newId(), client.id, appointmentId, kind, body, phone, idempotency],
    );
    return { status: "dry_run", body };
  }

  try {
    const sid = await twilioSend(phone, body);
    await sql(
      `insert into message_log
        (id, client_id, appointment_id, direction, kind, body, to_phone, status, idempotency_key, provider_sid)
       values ($1,$2,$3,'outbound',$4,$5,$6,'sent',$7,$8)`,
      [newId(), client.id, appointmentId, kind, body, phone, idempotency, sid],
    );
    return { status: "sent", body };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Send failed";
    await sql(
      `insert into message_log
        (id, client_id, appointment_id, direction, kind, body, to_phone, status, idempotency_key, error)
       values ($1,$2,$3,'outbound',$4,$5,$6,'failed',$7,$8)`,
      [newId(), client.id, appointmentId, kind, body, phone, idempotency, message],
    );
    return { status: "failed", body };
  }
}

export async function sendDueReminders(): Promise<number> {
  const settings = await getSettings();
  if (!settings.twilioBackupEnabled) return 0;
  const hours = settings.reminderHours || 24;
  const windowStart = new Date(Date.now() + (hours - 1) * 60 * 60 * 1000);
  const windowEnd = new Date(Date.now() + (hours + 1) * 60 * 60 * 1000);
  const rows = await sql<{ id: string }>(
    `select id from appointments
     where client_id is not null
       and status in ('scheduled', 'confirmed')
       and start_at >= $1 and start_at <= $2
       and (square_booking_id is null or square_sync_status <> 'synced')`,
    [windowStart.toISOString(), windowEnd.toISOString()],
  );
  let sent = 0;
  for (const row of rows) {
    const result = await sendAppointmentMessage(row.id, "reminder");
    if (result.status === "sent" || result.status === "dry_run") sent += 1;
  }
  return sent;
}

export async function handleInboundSms(from: string, body: string): Promise<string> {
  const phone = normalizePhone(from);
  const text = body.trim();
  const upper = text.toUpperCase();
  const clients = await sql<ClientRow>(
    "select id, name, phone, sms_consent, sms_opt_out from clients where phone = $1",
    [phone],
  );
  const client = clients[0] ?? null;
  await sql(
    `insert into message_log
      (id, client_id, direction, kind, body, from_phone, to_phone, status)
     values ($1,$2,'inbound','inbound',$3,$4,$5,'received')`,
    [newId(), client?.id ?? null, text, phone, process.env.TWILIO_FROM_NUMBER ?? ""],
  );

  if (!client) return "Thanks for texting Done by Darcee.";

  if (["STOP", "STOPALL", "UNSUBSCRIBE", "CANCEL", "END", "QUIT"].includes(upper)) {
    await sql(
      "update clients set sms_opt_out = true, sms_opt_out_at = now(), updated_at = now() where id = $1",
      [client.id],
    );
    return "You are opted out of Done by Darcee texts. Reply START to opt back in.";
  }
  if (["START", "UNSTOP", "YES START"].includes(upper)) {
    await sql(
      `update clients
       set sms_opt_out = false, sms_opt_out_at = null, sms_consent = true,
           sms_consent_at = coalesce(sms_consent_at, now()), updated_at = now()
       where id = $1`,
      [client.id],
    );
    return "You are opted back in to Done by Darcee texts.";
  }
  if (["C", "YES", "Y", "CONFIRM", "CONFIRMED"].includes(upper)) {
    const upcoming = await sql<{ id: string }>(
      `select id from appointments
       where client_id = $1 and status in ('scheduled', 'confirmed') and start_at >= now() - interval '2 hours'
       order by start_at asc limit 1`,
      [client.id],
    );
    if (upcoming[0]) {
      await sql(
        `update appointments
         set confirmation_status = 'confirmed', status = case when status = 'scheduled' then 'confirmed' else status end,
             updated_at = now()
         where id = $1`,
        [upcoming[0].id],
      );
      return "Thanks, you're confirmed. See you soon!";
    }
    return "Thanks! We could not find an upcoming appointment to confirm.";
  }
  return "Thanks for the note. Darcee will see it in the app.";
}

export function verifyTwilioSignature(
  url: string,
  params: Record<string, string>,
  signature: string | null,
): boolean {
  const token = process.env.TWILIO_AUTH_TOKEN?.trim() ?? "";
  if (!token || !signature) return false;
  const data =
    url +
    Object.keys(params)
      .sort()
      .map((key) => key + params[key])
      .join("");
  const expected = createHmac("sha1", token).update(data, "utf8").digest("base64");
  const a = Buffer.from(expected);
  const b = Buffer.from(signature);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function twilioSend(to: string, body: string): Promise<string> {
  const sid = process.env.TWILIO_ACCOUNT_SID!.trim();
  const token = process.env.TWILIO_AUTH_TOKEN!.trim();
  const from = process.env.TWILIO_FROM_NUMBER!.trim();
  const auth = Buffer.from(`${sid}:${token}`).toString("base64");
  const response = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: "POST",
    headers: {
      authorization: `Basic ${auth}`,
      "content-type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({ To: to, From: from, Body: body }),
  });
  const json = (await response.json()) as { sid?: string; message?: string };
  if (!response.ok || !json.sid) {
    throw new Error(json.message || `Twilio error ${response.status}`);
  }
  return json.sid;
}

async function logSkip(
  clientId: string | null,
  appointmentId: string,
  kind: string,
  status: string,
  reason: string,
): Promise<void> {
  const key = `skip:${kind}:${appointmentId}:${status}`;
  await sql(
    `insert into message_log
      (id, client_id, appointment_id, direction, kind, body, status, idempotency_key)
     values ($1,$2,$3,'outbound',$4,$5,$6,$7)
     on conflict (idempotency_key) do nothing`,
    [newId(), clientId, appointmentId, kind, reason, status, key],
  );
}
