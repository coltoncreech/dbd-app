import { requireApiUser } from "@/lib/auth";
import { calendarStatus } from "@/lib/calendar";
import { json, readJson } from "@/lib/http";
import { getSettings, googleConfigured, saveSettings, twilioConfigured, type AppSettings } from "@/lib/settings";
import { squareStatus } from "@/lib/square";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = await requireApiUser(request);
  if (user instanceof Response) return user;
  const settings = await getSettings();
  return json({
    settings,
    googleConfigured: googleConfigured(),
    twilioConfigured: twilioConfigured(),
    calendar: await calendarStatus(),
    square: await squareStatus(),
    envAllowlist: Boolean(process.env.ALLOWED_EMAILS?.trim()),
  });
}

export async function PATCH(request: Request) {
  const user = await requireApiUser(request);
  if (user instanceof Response) return user;
  const body = await readJson<Partial<AppSettings>>(request);
  const settings = await saveSettings(body);
  return json({ settings });
}
