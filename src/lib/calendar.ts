import { sql } from "./db";
import { decryptSecret, encryptSecret } from "./crypto";
import { hasPersonalReadScopes } from "./google";
import { newId } from "./ids";
import { googleConfigured, getSettings } from "./settings";

export const CALENDAR_NAME = "Done by Darcee";
const CALENDAR_COLOR = "#c45c6a";
const CALENDAR_FOREGROUND = "#ffffff";

export type CalendarStatus = {
  mode: "live" | "dry-run";
  connected: boolean;
  calendarId: string | null;
  calendarName: string | null;
  lastSyncAt: string | null;
  lastSyncError: string | null;
  email: string | null;
  needsPersonalConsent: boolean;
};

export type AppCalendar = {
  id: string;
  name: string;
};

export async function calendarStatus(): Promise<CalendarStatus> {
  const rows = await sql<{
    email: string;
    calendar_id: string | null;
    calendar_name: string | null;
    last_sync_at: string | null;
    last_sync_error: string | null;
    refresh_token_enc: string | null;
    granted_scopes: string | null;
  }>(
    "select email, calendar_id, calendar_name, last_sync_at, last_sync_error, refresh_token_enc, granted_scopes from google_accounts order by email limit 1",
  );
  const row = rows[0];
  const connected = Boolean(row?.refresh_token_enc && googleConfigured());
  return {
    mode: connected ? "live" : "dry-run",
    connected,
    calendarId: row?.calendar_id ?? null,
    calendarName: row?.calendar_name ?? null,
    lastSyncAt: row?.last_sync_at ?? null,
    lastSyncError: row?.last_sync_error ?? null,
    email: row?.email ?? null,
    needsPersonalConsent: connected && !hasPersonalReadScopes(row?.granted_scopes),
  };
}

export async function storeGoogleTokens(opts: {
  email: string;
  accessToken: string;
  refreshToken?: string;
  expiresIn?: number;
  scopes?: string;
}): Promise<void> {
  const accessEnc = await encryptSecret(opts.accessToken);
  const refreshEnc = opts.refreshToken ? await encryptSecret(opts.refreshToken) : null;
  const expiry = new Date(Date.now() + (opts.expiresIn ?? 3500) * 1000).toISOString();
  await sql(
    `insert into google_accounts (email, refresh_token_enc, access_token_enc, token_expiry, granted_scopes)
     values ($1,$2,$3,$4,$5)
     on conflict (email) do update set
       access_token_enc = excluded.access_token_enc,
       token_expiry = excluded.token_expiry,
       refresh_token_enc = coalesce(excluded.refresh_token_enc, google_accounts.refresh_token_enc),
       granted_scopes = coalesce(excluded.granted_scopes, google_accounts.granted_scopes)`,
    [opts.email.toLowerCase(), refreshEnc, accessEnc, expiry, opts.scopes?.trim() || null],
  );
}

export async function googleAccessToken(): Promise<string | null> {
  return accessToken();
}

export async function pushAppointment(appointmentId: string): Promise<void> {
  const status = await calendarStatus();
  if (status.mode !== "live") return;
  const appt = await loadAppointment(appointmentId);
  if (!appt) return;
  const token = await accessToken();
  if (!token) return;
  const calendarId = await ensureCalendar(token, status.email!);
  assertStudioCalendar(calendarId, status.email!);
  if (!calendarId) return;
  const settings = await getSettings();
  const start = new Date(appt.start_at);
  const end = new Date(start.getTime() + appt.duration_minutes * 60000);
  const body = {
    summary: appt.title || "Appointment",
    description: [
      appt.notes,
      appt.client_id ? "" : "Unlinked calendar event",
      `Done by Darcee id: ${appt.id}`,
    ]
      .filter(Boolean)
      .join("\n"),
    start: { dateTime: start.toISOString(), timeZone: settings.timezone },
    end: { dateTime: end.toISOString(), timeZone: settings.timezone },
    status: appt.status === "cancelled" ? "cancelled" : "confirmed",
  };

  if (appt.status === "cancelled" && appt.google_event_id) {
    assertStudioCalendar(calendarId, status.email!);
    await fetch(
      `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(appt.google_event_id)}`,
      { method: "DELETE", headers: { authorization: `Bearer ${token}` } },
    );
    return;
  }

  if (appt.google_event_id) {
    assertStudioCalendar(calendarId, status.email!);
    await fetch(
      `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(appt.google_event_id)}`,
      {
        method: "PATCH",
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
        body: JSON.stringify(body),
      },
    );
    return;
  }

  assertStudioCalendar(calendarId, status.email!);
  const created = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events`,
    {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify(body),
    },
  );
  const json = (await created.json()) as { id?: string };
  if (json.id) {
    await sql(
      "update appointments set google_event_id = $1, google_calendar_id = $2, updated_at = now() where id = $3",
      [json.id, calendarId, appointmentId],
    );
  }
}

export async function syncCalendar(): Promise<{ mode: string; pulled: number; error?: string }> {
  const status = await calendarStatus();
  if (status.mode !== "live" || !status.email) {
    return { mode: "dry-run", pulled: 0 };
  }
  try {
    const token = await accessToken();
    if (!token) return { mode: "dry-run", pulled: 0 };
    const calendarId = await ensureCalendar(token, status.email);
    assertStudioCalendar(calendarId, status.email);
    const params = new URLSearchParams({
      singleEvents: "true",
      showDeleted: "true",
      maxResults: "250",
    });
    const account = await sql<{ sync_token: string | null }>(
      "select sync_token from google_accounts where email = $1",
      [status.email],
    );
    if (account[0]?.sync_token) params.set("syncToken", account[0].sync_token);
    else params.set("timeMin", new Date(Date.now() - 60 * 24 * 60 * 60 * 1000).toISOString());

    const response = await fetch(
      `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events?${params}`,
      { headers: { authorization: `Bearer ${token}` } },
    );
    if (response.status === 410) {
      await sql("update google_accounts set sync_token = null where email = $1", [status.email]);
      return syncCalendar();
    }
    const json = (await response.json()) as {
      items?: Array<{
        id: string;
        status?: string;
        summary?: string;
        description?: string;
        start?: { dateTime?: string; date?: string };
        end?: { dateTime?: string; date?: string };
      }>;
      nextSyncToken?: string;
      error?: { message?: string };
    };
    if (!response.ok) throw new Error(json.error?.message || "Calendar sync failed");

    let pulled = 0;
    let pageToken: string | undefined;
    let nextSyncToken = json.nextSyncToken;
    let items = json.items ?? [];
    pageToken = (json as { nextPageToken?: string }).nextPageToken;
    while (true) {
      for (const event of items) {
        pulled += await applyRemoteEvent(event, calendarId);
      }
      if (!pageToken) break;
      params.set("pageToken", pageToken);
      const next = await fetch(
        `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events?${params}`,
        { headers: { authorization: `Bearer ${token}` } },
      );
      const page = (await next.json()) as typeof json & { nextPageToken?: string };
      if (!next.ok) throw new Error(page.error?.message || "Calendar sync failed");
      items = page.items ?? [];
      pageToken = page.nextPageToken;
      nextSyncToken = page.nextSyncToken ?? nextSyncToken;
    }
    await sql(
      `update google_accounts
       set sync_token = $1, last_sync_at = now(), last_sync_error = null, calendar_id = $2
       where email = $3`,
      [nextSyncToken ?? account[0]?.sync_token ?? null, calendarId, status.email],
    );
    return { mode: "live", pulled };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Calendar sync failed";
    if (status.email) {
      await sql("update google_accounts set last_sync_error = $1 where email = $2", [
        message,
        status.email,
      ]);
    }
    return { mode: "live", pulled: 0, error: message };
  }
}

async function applyRemoteEvent(
  event: {
    id: string;
    status?: string;
    summary?: string;
    description?: string;
    start?: { dateTime?: string; date?: string };
    end?: { dateTime?: string; date?: string };
  },
  calendarId: string,
): Promise<number> {
  const existing = await sql<{ id: string; client_id: string | null }>(
    "select id, client_id from appointments where google_event_id = $1",
    [event.id],
  );
  if (event.status === "cancelled") {
    if (existing[0]) {
      await sql(
        "update appointments set status = 'cancelled', updated_at = now() where id = $1",
        [existing[0].id],
      );
      return 1;
    }
    return 0;
  }
  const startRaw = event.start?.dateTime || (event.start?.date ? `${event.start.date}T09:00:00Z` : null);
  const endRaw = event.end?.dateTime || (event.end?.date ? `${event.end.date}T10:00:00Z` : null);
  if (!startRaw) return 0;
  const start = new Date(startRaw);
  const end = endRaw ? new Date(endRaw) : new Date(start.getTime() + 60 * 60000);
  const duration = Math.max(15, Math.round((end.getTime() - start.getTime()) / 60000));
  if (existing[0]) {
    await sql(
      `update appointments
       set start_at = $1, duration_minutes = $2, title = coalesce(nullif($3, ''), title), updated_at = now()
       where id = $4`,
      [start.toISOString(), duration, event.summary ?? "", existing[0].id],
    );
    return 1;
  }
  await sql(
    `insert into appointments
      (id, client_id, title, start_at, duration_minutes, notes, status, source, google_event_id, google_calendar_id)
     values ($1,null,$2,$3,$4,$5,'scheduled','calendar',$6,$7)`,
    [
      newId(),
      event.summary || "Calendar event",
      start.toISOString(),
      duration,
      event.description ?? "",
      event.id,
      calendarId,
    ],
  );
  return 1;
}

export async function ensureStudioCalendar(): Promise<string> {
  const status = await calendarStatus();
  if (status.mode !== "live" || !status.email) {
    throw new Error("Google Calendar is not connected.");
  }
  const token = await accessToken();
  if (!token) throw new Error("Google Calendar is not connected.");
  return ensureCalendar(token, status.email);
}

export async function listAppCalendars(): Promise<AppCalendar[]> {
  const status = await calendarStatus();
  if (!status.email) return [];
  const ids = await storedAppCalendarIds(status.email);
  if (status.calendarId && !ids.includes(status.calendarId)) ids.unshift(status.calendarId);
  const token = await accessToken();
  if (!token) return [];
  const calendars: AppCalendar[] = [];
  for (const id of ids) {
    if (isPersonalCalendar(id, status.email)) continue;
    const meta = await readAppCalendar(token, id);
    if (meta) calendars.push(meta);
  }
  return calendars;
}

export async function selectStudioCalendar(calendarId: string): Promise<AppCalendar> {
  const status = await calendarStatus();
  if (!status.email) throw new Error("Google Calendar is not connected.");
  assertStudioCalendar(calendarId, status.email);
  const token = await accessToken();
  if (!token) throw new Error("Google Calendar is not connected.");
  const meta = await readAppCalendar(token, calendarId);
  if (!meta) throw new Error("That calendar is not one this app created.");
  await rememberCalendar(status.email, meta);
  await paintCalendar(token, meta.id);
  await sql("update google_accounts set sync_token = null where email = $1", [status.email]);
  return meta;
}

async function ensureCalendar(token: string, email: string): Promise<string> {
  const existing = await sql<{ calendar_id: string | null }>(
    "select calendar_id from google_accounts where email = $1",
    [email],
  );
  const stored = existing[0]?.calendar_id?.trim() ?? "";
  if (stored && !isPersonalCalendar(stored, email)) {
    const meta = await readAppCalendar(token, stored);
    if (meta) {
      await rememberCalendar(email, meta);
      await paintCalendar(token, meta.id);
      return meta.id;
    }
  }

  const known = await storedAppCalendarIds(email);
  for (const id of known) {
    if (isPersonalCalendar(id, email)) continue;
    const meta = await readAppCalendar(token, id);
    if (meta?.name === CALENDAR_NAME) {
      await rememberCalendar(email, meta);
      await paintCalendar(token, meta.id);
      return meta.id;
    }
  }

  const settings = await getSettings();
  const created = await fetch("https://www.googleapis.com/calendar/v3/calendars", {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({
      summary: CALENDAR_NAME,
      description: "Nail appointments for Done by Darcee. Turn this calendar on or off in Google Calendar. Personal events stay on the other calendars.",
      timeZone: settings.timezone,
    }),
  });
  const json = (await created.json()) as { id?: string; summary?: string; error?: { message?: string } };
  if (!created.ok || !json.id) {
    throw new Error(json.error?.message || "Could not create the Done by Darcee calendar");
  }
  assertStudioCalendar(json.id, email);
  const meta = { id: json.id, name: json.summary || CALENDAR_NAME };
  await rememberCalendar(email, meta);
  await paintCalendar(token, meta.id);
  return meta.id;
}

function isPersonalCalendar(calendarId: string, email: string): boolean {
  const id = calendarId.trim().toLowerCase();
  return !id || id === "primary" || id === email.trim().toLowerCase();
}

function assertStudioCalendar(calendarId: string, email: string): void {
  if (isPersonalCalendar(calendarId, email)) {
    throw new Error("The studio calendar must stay separate from the personal calendar.");
  }
}

async function readAppCalendar(token: string, calendarId: string): Promise<AppCalendar | null> {
  const response = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}`,
    { headers: { authorization: `Bearer ${token}` } },
  );
  if (!response.ok) return null;
  const json = (await response.json()) as { id?: string; summary?: string };
  if (!json.id) return null;
  return { id: json.id, name: json.summary || CALENDAR_NAME };
}

async function rememberCalendar(email: string, calendar: AppCalendar): Promise<void> {
  assertStudioCalendar(calendar.id, email);
  await sql(
    "update google_accounts set calendar_id = $1, calendar_name = $2 where email = $3",
    [calendar.id, calendar.name, email],
  );
  const ids = await storedAppCalendarIds(email);
  if (!ids.includes(calendar.id)) ids.push(calendar.id);
  await sql(
    `insert into settings (key, value) values ($1, $2)
     on conflict (key) do update set value = excluded.value`,
    [`app_calendars:${email}`, JSON.stringify(ids)],
  );
}

async function storedAppCalendarIds(email: string): Promise<string[]> {
  const rows = await sql<{ value: string }>("select value from settings where key = $1", [
    `app_calendars:${email}`,
  ]);
  if (!rows[0]?.value) return [];
  try {
    const parsed = JSON.parse(rows[0].value) as unknown;
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

async function paintCalendar(token: string, calendarId: string): Promise<void> {
  await fetch(
    `https://www.googleapis.com/calendar/v3/users/me/calendarList/${encodeURIComponent(calendarId)}?colorRgbFormat=true`,
    {
      method: "PATCH",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({
        selected: true,
        hidden: false,
        backgroundColor: CALENDAR_COLOR,
        foregroundColor: CALENDAR_FOREGROUND,
      }),
    },
  ).catch(() => undefined);
}

async function accessToken(): Promise<string | null> {
  const rows = await sql<{
    email: string;
    refresh_token_enc: string | null;
    access_token_enc: string | null;
    token_expiry: string | null;
  }>("select email, refresh_token_enc, access_token_enc, token_expiry from google_accounts limit 1");
  const row = rows[0];
  if (!row?.refresh_token_enc) return null;
  if (row.access_token_enc && row.token_expiry && new Date(row.token_expiry).getTime() > Date.now() + 60000) {
    return decryptSecret(row.access_token_enc);
  }
  const refresh = await decryptSecret(row.refresh_token_enc);
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID!.trim(),
      client_secret: process.env.GOOGLE_CLIENT_SECRET!.trim(),
      refresh_token: refresh,
      grant_type: "refresh_token",
    }),
  });
  const json = (await response.json()) as { access_token?: string; expires_in?: number; scope?: string };
  if (!json.access_token) return null;
  await storeGoogleTokens({
    email: row.email,
    accessToken: json.access_token,
    expiresIn: json.expires_in,
    scopes: json.scope,
  });
  return json.access_token;
}

async function loadAppointment(id: string) {
  const rows = await sql<{
    id: string;
    client_id: string | null;
    title: string;
    start_at: string;
    duration_minutes: number;
    notes: string;
    status: string;
    google_event_id: string | null;
  }>(
    "select id, client_id, title, start_at, duration_minutes, notes, status, google_event_id from appointments where id = $1",
    [id],
  );
  return rows[0] ?? null;
}
