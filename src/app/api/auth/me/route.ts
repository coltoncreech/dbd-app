import { requireApiUser } from "@/lib/auth";
import { calendarStatus } from "@/lib/calendar";
import { json } from "@/lib/http";
import { getSettings, googleConfigured, twilioConfigured } from "@/lib/settings";
import { sendDueReminders } from "@/lib/sms";
import { syncCalendar } from "@/lib/calendar";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = await requireApiUser(request);
  if (user instanceof Response) return user;
  void sendDueReminders().catch(() => 0);
  void syncCalendar().catch(() => undefined);
  const settings = await getSettings();
  const calendar = await calendarStatus();
  return json({
    user,
    settings: { timezone: settings.timezone, businessName: settings.businessName, cancelFeeCents: settings.cancelFeeCents },
    googleConfigured: googleConfigured(),
    twilioConfigured: twilioConfigured(),
    calendar,
    smsMode: twilioConfigured() ? "live" : "dry-run",
    calendarMode: calendar.mode,
  });
}
