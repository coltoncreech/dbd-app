import { requireApiUser } from "@/lib/auth";
import { calendarStatus } from "@/lib/calendar";
import { json } from "@/lib/http";
import { getSettings, googleConfigured, twilioConfigured } from "@/lib/settings";
import { sendDueReminders } from "@/lib/sms";
import { syncCalendar } from "@/lib/calendar";
import { squareStatus, syncSquareBookings } from "@/lib/square";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = await requireApiUser(request);
  if (user instanceof Response) return user;
  void sendDueReminders().catch(() => 0);
  void syncCalendar().catch(() => undefined);
  void syncSquareBookings().catch(() => undefined);
  const settings = await getSettings();
  const calendar = await calendarStatus();
  const square = await squareStatus();
  const smsMode = square.mode === "live" ? "square" : settings.twilioBackupEnabled ? (twilioConfigured() ? "twilio-backup" : "dry-run") : "square-dry-run";
  return json({
    user,
    settings: { timezone: settings.timezone, businessName: settings.businessName, cancelFeeCents: settings.cancelFeeCents },
    googleConfigured: googleConfigured(),
    twilioConfigured: twilioConfigured(),
    twilioBackupEnabled: settings.twilioBackupEnabled,
    calendar,
    square,
    smsMode,
    calendarMode: calendar.mode,
  });
}
