import { requireApiUser } from "@/lib/auth";
import {
  calendarStatus,
  ensureStudioCalendar,
  listAppCalendars,
  selectStudioCalendar,
} from "@/lib/calendar";
import { json, readJson } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = await requireApiUser(request);
  if (user instanceof Response) return user;
  const status = await calendarStatus();
  const calendars = status.connected ? await listAppCalendars().catch(() => []) : [];
  return json({ calendar: status, calendars });
}

export async function POST(request: Request) {
  const user = await requireApiUser(request);
  if (user instanceof Response) return user;
  const body = await readJson<{ calendarId?: string; create?: boolean }>(request);
  if (body.create || !body.calendarId) {
    const id = await ensureStudioCalendar();
    return json({ calendar: await calendarStatus(), calendars: await listAppCalendars(), calendarId: id });
  }
  const selected = await selectStudioCalendar(body.calendarId);
  return json({ calendar: await calendarStatus(), calendars: await listAppCalendars(), selected });
}
