import { json } from "@/lib/http";
import { sendDueReminders } from "@/lib/sms";
import { syncCalendar } from "@/lib/calendar";
import { syncSquareBookings } from "@/lib/square";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET?.trim() ?? "";
  const header = request.headers.get("authorization") ?? "";
  if (!secret || header !== `Bearer ${secret}`) {
    return json({ error: "Unauthorized" }, 401);
  }
  const reminders = await sendDueReminders();
  const calendar = await syncCalendar();
  const square = await syncSquareBookings();
  return json({ reminders, calendar, square });
}

export async function GET(request: Request) {
  return POST(request);
}
