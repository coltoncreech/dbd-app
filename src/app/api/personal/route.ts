import { requireApiUser } from "@/lib/auth";
import { json } from "@/lib/http";
import { personalAgenda } from "@/lib/personal";
import { getSettings } from "@/lib/settings";
import { addDays, todayInTz, zonedLocalToUtc } from "@/lib/tz";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = await requireApiUser(request);
  if (user instanceof Response) return user;
  const settings = await getSettings();
  const url = new URL(request.url);
  const view = url.searchParams.get("view") ?? "day";
  const date = url.searchParams.get("date") || todayInTz(settings.timezone);
  const startDate = date;
  const endDate = view === "week" ? addDays(startDate, 7) : addDays(date, 1);
  const from = zonedLocalToUtc(startDate, "00:00", settings.timezone).toISOString();
  const to = zonedLocalToUtc(endDate, "00:00", settings.timezone).toISOString();
  const agenda = await personalAgenda(from, to, url.searchParams.get("refresh") === "1");
  return json({ ...agenda, date: startDate, view, timezone: settings.timezone });
}
