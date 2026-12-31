import { calendarStatus, googleAccessToken } from "./calendar";
import { sql } from "./db";
import { hasPersonalReadScopes } from "./google";
import type { PersonalBlock } from "./personal-overlap";
import { getSettings } from "./settings";
import { addDays, todayInTz, zonedLocalToUtc } from "./tz";

const CACHE_MS = 5 * 60 * 1000;

export type PersonalCalendarChoice = {
  id: string;
  name: string;
  primary: boolean;
  selected: boolean;
};

export type PersonalAgenda = {
  mode: "live" | "dry-run";
  needsConsent: boolean;
  showTitles: boolean;
  events: PersonalBlock[];
};

export async function personalShowTitles(): Promise<boolean> {
  const rows = await sql<{ value: string }>("select value from settings where key = $1", ["personal_show_titles"]);
  return rows[0]?.value !== "false";
}

export async function personalAgenda(from: string, to: string, force = false): Promise<PersonalAgenda> {
  const status = await calendarStatus();
  const showTitles = await personalShowTitles();
  if (status.mode !== "live") {
    return { mode: "dry-run", needsConsent: false, showTitles, events: await sampleEvents(from, to) };
  }
  if (status.needsPersonalConsent) {
    return { mode: "live", needsConsent: true, showTitles, events: [] };
  }
  await refreshPersonalRange(from, to, force);
  return {
    mode: "live",
    needsConsent: false,
    showTitles,
    events: await cachedEvents(from, to, showTitles),
  };
}

export async function listPersonalCalendars(): Promise<{
  mode: "live" | "dry-run";
  needsConsent: boolean;
  showTitles: boolean;
  calendars: PersonalCalendarChoice[];
}> {
  const status = await calendarStatus();
  const showTitles = await personalShowTitles();
  if (status.mode !== "live") {
    const family = await sql<{ value: string }>("select value from settings where key = $1", ["personal_sample_family"]);
    return {
      mode: "dry-run",
      needsConsent: false,
      showTitles,
      calendars: [
        { id: "sample-primary", name: "Personal", primary: true, selected: true },
        { id: "sample-family", name: "Family", primary: false, selected: family[0]?.value === "true" },
      ],
    };
  }
  if (status.needsPersonalConsent) {
    return { mode: "live", needsConsent: true, showTitles, calendars: [] };
  }
  await refreshCalendarList();
  const rows = await sql<{
    calendar_id: string;
    name: string;
    primary_calendar: boolean;
    selected: boolean;
  }>("select calendar_id, name, primary_calendar, selected from personal_calendars order by primary_calendar desc, name");
  return {
    mode: "live",
    needsConsent: false,
    showTitles,
    calendars: rows.map((row) => ({
      id: row.calendar_id,
      name: row.name,
      primary: row.primary_calendar,
      selected: row.selected,
    })),
  };
}

export async function savePersonalChoices(selectedIds: string[], showTitles: boolean): Promise<void> {
  const status = await calendarStatus();
  await sql(
    `insert into settings (key, value) values ($1, $2)
     on conflict (key) do update set value = excluded.value`,
    ["personal_show_titles", showTitles ? "true" : "false"],
  );
  if (status.mode !== "live") {
    await saveSampleFamily(selectedIds.includes("sample-family"));
    return;
  }
  if (status.needsPersonalConsent) return;
  const known = await sql<{ calendar_id: string }>("select calendar_id from personal_calendars");
  const allowed = new Set(known.map((row) => row.calendar_id));
  const chosen = new Set(selectedIds.filter((id) => allowed.has(id)));
  for (const row of known) {
    await sql("update personal_calendars set selected = $1 where calendar_id = $2", [
      chosen.has(row.calendar_id),
      row.calendar_id,
    ]);
  }
  await sql(
    `insert into settings (key, value) values ($1, $2)
     on conflict (key) do update set value = excluded.value`,
    ["personal_choice_saved", "true"],
  );
  await sql("delete from personal_events");
  await clearCacheWindow();
}

export async function syncPersonalCalendars(force = false): Promise<{ mode: string; pulled: number; needsConsent?: boolean; error?: string }> {
  const status = await calendarStatus();
  if (status.mode !== "live") return { mode: "dry-run", pulled: 0 };
  if (status.needsPersonalConsent) return { mode: "live", pulled: 0, needsConsent: true };
  const settings = await getSettings();
  const today = todayInTz(settings.timezone);
  const from = zonedLocalToUtc(addDays(today, -7), "00:00", settings.timezone).toISOString();
  const to = zonedLocalToUtc(addDays(today, 42), "00:00", settings.timezone).toISOString();
  try {
    const pulled = await refreshPersonalRange(from, to, force);
    return { mode: "live", pulled };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Personal calendar sync failed";
    return { mode: "live", pulled: 0, error: message };
  }
}

async function refreshPersonalRange(from: string, to: string, force: boolean): Promise<number> {
  if (!force && (await cacheCovers(from, to))) {
    return 0;
  }
  await refreshCalendarList();
  const token = await googleAccessToken();
  if (!token) return 0;
  const selected = await sql<{ calendar_id: string; name: string }>(
    "select calendar_id, name from personal_calendars where selected = true",
  );
  let pulled = 0;
  for (const calendar of selected) {
    pulled += await pullCalendarEvents(token, calendar.calendar_id, from, to);
  }
  await rememberCacheWindow(from, to);
  return pulled;
}

async function refreshCalendarList(): Promise<void> {
  const status = await calendarStatus();
  const token = await googleAccessToken();
  if (!token || !status.email) return;
  const scopes = await sql<{ granted_scopes: string | null }>(
    "select granted_scopes from google_accounts where email = $1",
    [status.email],
  );
  if (!hasPersonalReadScopes(scopes[0]?.granted_scopes)) return;

  const studioId = status.calendarId;
  const items: Array<{ id: string; summary: string; primary: boolean }> = [];
  let pageToken = "";
  do {
    const params = new URLSearchParams({ maxResults: "250" });
    if (pageToken) params.set("pageToken", pageToken);
    const response = await fetch(`https://www.googleapis.com/calendar/v3/users/me/calendarList?${params}`, {
      headers: { authorization: `Bearer ${token}` },
    });
    const json = (await response.json()) as {
      items?: Array<{ id?: string; summary?: string; primary?: boolean }>;
      nextPageToken?: string;
      error?: { message?: string };
    };
    if (!response.ok) throw new Error(json.error?.message || "Could not list Google calendars");
    for (const item of json.items ?? []) {
      if (!item.id) continue;
      if (studioId && item.id === studioId) continue;
      if (item.id === "primary" && studioId === status.email) continue;
      items.push({ id: item.id, summary: item.summary || "Calendar", primary: Boolean(item.primary) });
    }
    pageToken = json.nextPageToken ?? "";
  } while (pageToken);

  const saved = await sql<{ value: string }>("select value from settings where key = $1", ["personal_choice_saved"]);
  const choiceSaved = saved[0]?.value === "true";
  const existing = await sql<{ calendar_id: string }>("select calendar_id from personal_calendars");
  const known = new Set(existing.map((row) => row.calendar_id));
  for (const item of items) {
    const selected = known.has(item.id) ? null : !choiceSaved && item.primary;
    if (known.has(item.id)) {
      await sql(
        "update personal_calendars set name = $1, primary_calendar = $2 where calendar_id = $3",
        [item.summary, item.primary, item.id],
      );
    } else {
      await sql(
        `insert into personal_calendars (calendar_id, name, primary_calendar, selected)
         values ($1,$2,$3,$4)`,
        [item.id, item.summary, item.primary, Boolean(selected)],
      );
    }
  }
}

async function pullCalendarEvents(token: string, calendarId: string, from: string, to: string): Promise<number> {
  const settings = await getSettings();
  const events: PersonalBlock[] = [];
  let pageToken = "";
  do {
    const params = new URLSearchParams({
      singleEvents: "true",
      orderBy: "startTime",
      timeMin: from,
      timeMax: to,
      maxResults: "250",
    });
    if (pageToken) params.set("pageToken", pageToken);
    const response = await fetch(
      `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events?${params}`,
      { method: "GET", headers: { authorization: `Bearer ${token}` } },
    );
    const json = (await response.json()) as {
      items?: Array<{
        id?: string;
        status?: string;
        summary?: string;
        transparency?: string;
        eventType?: string;
        start?: { dateTime?: string; date?: string };
        end?: { dateTime?: string; date?: string };
      }>;
      nextPageToken?: string;
      error?: { message?: string };
    };
    if (response.status === 403) {
      throw new Error("Google needs permission to read personal calendars.");
    }
    if (!response.ok) throw new Error(json.error?.message || "Could not read a personal calendar");
    for (const event of json.items ?? []) {
      if (!event.id || event.status === "cancelled") continue;
      if (event.eventType === "workingLocation") continue;
      const allDay = Boolean(event.start?.date && !event.start?.dateTime);
      const startAt = allDay
        ? zonedLocalToUtc(event.start!.date!, "00:00", settings.timezone).toISOString()
        : event.start?.dateTime;
      const endAt = allDay
        ? zonedLocalToUtc(event.end?.date || addDays(event.start!.date!, 1), "00:00", settings.timezone).toISOString()
        : event.end?.dateTime || event.start?.dateTime;
      if (!startAt || !endAt) continue;
      events.push({
        id: `${calendarId}:${event.id}`,
        calendarId,
        calendarName: "",
        title: event.summary?.trim() || "Busy",
        startAt,
        endAt,
        allDay,
      });
    }
    pageToken = json.nextPageToken ?? "";
  } while (pageToken);

  await sql(
    `delete from personal_events
     where calendar_id = $1 and start_at < $2 and end_at > $3`,
    [calendarId, to, from],
  );
  for (const event of events) {
    await sql(
      `insert into personal_events (event_key, calendar_id, event_id, title, start_at, end_at, all_day, updated_at)
       values ($1,$2,$3,$4,$5,$6,$7, now())
       on conflict (event_key) do update set
         title = excluded.title,
         start_at = excluded.start_at,
         end_at = excluded.end_at,
         all_day = excluded.all_day,
         updated_at = now()`,
      [event.id, calendarId, event.id.slice(calendarId.length + 1), event.title, event.startAt, event.endAt, event.allDay],
    );
  }
  return events.length;
}

async function cachedEvents(from: string, to: string, showTitles: boolean): Promise<PersonalBlock[]> {
  const rows = await sql<{
    event_key: string;
    calendar_id: string;
    name: string;
    title: string;
    start_at: string;
    end_at: string;
    all_day: boolean;
  }>(
    `select e.event_key, e.calendar_id, c.name, e.title, e.start_at, e.end_at, e.all_day
     from personal_events e
     join personal_calendars c on c.calendar_id = e.calendar_id
     where c.selected = true and e.start_at < $1 and e.end_at > $2
     order by e.all_day desc, e.start_at`,
    [to, from],
  );
  return rows.map((row) => ({
    id: row.event_key,
    calendarId: row.calendar_id,
    calendarName: row.name,
    title: showTitles ? row.title : "Busy",
    startAt: new Date(row.start_at).toISOString(),
    endAt: new Date(row.end_at).toISOString(),
    allDay: row.all_day,
  }));
}

async function sampleEvents(from: string, to: string): Promise<PersonalBlock[]> {
  const settings = await getSettings();
  const showTitles = await personalShowTitles();
  const today = todayInTz(settings.timezone);
  const samples: PersonalBlock[] = [
    {
      id: "sample-all-day",
      calendarId: "sample-primary",
      calendarName: "Personal",
      title: "Sample · school pictures",
      startAt: zonedLocalToUtc(today, "00:00", settings.timezone).toISOString(),
      endAt: zonedLocalToUtc(addDays(today, 1), "00:00", settings.timezone).toISOString(),
      allDay: true,
    },
    {
      id: "sample-dentist",
      calendarId: "sample-primary",
      calendarName: "Personal",
      title: "Sample · dentist",
      startAt: zonedLocalToUtc(today, "10:15", settings.timezone).toISOString(),
      endAt: zonedLocalToUtc(today, "11:00", settings.timezone).toISOString(),
      allDay: false,
    },
    {
      id: "sample-soccer",
      calendarId: "sample-primary",
      calendarName: "Personal",
      title: "Sample · soccer practice",
      startAt: zonedLocalToUtc(today, "16:00", settings.timezone).toISOString(),
      endAt: zonedLocalToUtc(today, "17:00", settings.timezone).toISOString(),
      allDay: false,
    },
  ];
  const family = await sql<{ value: string }>("select value from settings where key = $1", ["personal_sample_family"]);
  if (family[0]?.value === "true") {
    samples.push({
      id: "sample-family",
      calendarId: "sample-family",
      calendarName: "Family",
      title: "Sample · family dinner",
      startAt: zonedLocalToUtc(today, "18:30", settings.timezone).toISOString(),
      endAt: zonedLocalToUtc(today, "19:30", settings.timezone).toISOString(),
      allDay: false,
    });
  }
  return samples
    .filter((event) => event.startAt < to && event.endAt > from)
    .map((event) => ({ ...event, title: showTitles ? event.title : "Busy" }));
}

export async function saveSampleFamily(selected: boolean): Promise<void> {
  await sql(
    `insert into settings (key, value) values ($1, $2)
     on conflict (key) do update set value = excluded.value`,
    ["personal_sample_family", selected ? "true" : "false"],
  );
}

async function cacheCovers(from: string, to: string): Promise<boolean> {
  const rows = await sql<{ key: string; value: string }>(
    "select key, value from settings where key in ('personal_cache_from', 'personal_cache_to', 'personal_cache_at')",
  );
  const map = new Map(rows.map((row) => [row.key, row.value]));
  const cachedFrom = map.get("personal_cache_from");
  const cachedTo = map.get("personal_cache_to");
  const cachedAt = map.get("personal_cache_at");
  if (!cachedFrom || !cachedTo || !cachedAt) return false;
  if (Date.now() - Date.parse(cachedAt) > CACHE_MS) return false;
  return cachedFrom <= from && cachedTo >= to;
}

async function rememberCacheWindow(from: string, to: string): Promise<void> {
  const entries = [
    ["personal_cache_from", from],
    ["personal_cache_to", to],
    ["personal_cache_at", new Date().toISOString()],
  ];
  for (const [key, value] of entries) {
    await sql(
      `insert into settings (key, value) values ($1, $2)
       on conflict (key) do update set value = excluded.value`,
      [key, value],
    );
  }
}

async function clearCacheWindow(): Promise<void> {
  await sql("delete from settings where key in ('personal_cache_from', 'personal_cache_to', 'personal_cache_at')");
}
