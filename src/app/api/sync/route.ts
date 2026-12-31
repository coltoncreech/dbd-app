import { requireApiUser } from "@/lib/auth";
import { calendarStatus, syncCalendar } from "@/lib/calendar";
import { json } from "@/lib/http";
import { sendDueReminders } from "@/lib/sms";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const user = await requireApiUser(request);
  if (user instanceof Response) return user;
  const reminders = await sendDueReminders();
  const calendar = await syncCalendar();
  return json({ reminders, calendar, status: await calendarStatus() });
}
