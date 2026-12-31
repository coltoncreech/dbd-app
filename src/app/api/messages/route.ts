import { requireApiUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import { json } from "@/lib/http";
import { getSettings, twilioConfigured } from "@/lib/settings";
import { squareStatus } from "@/lib/square";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = await requireApiUser(request);
  if (user instanceof Response) return user;
  const messages = await sql(
    `select m.*, c.name as client_name
     from message_log m
     left join clients c on c.id = m.client_id
     order by m.created_at desc
     limit 100`,
  );
  const settings = await getSettings();
  const square = await squareStatus();
  const mode =
    square.mode === "live"
      ? "square"
      : settings.twilioBackupEnabled
        ? twilioConfigured()
          ? "twilio-backup"
          : "dry-run"
        : "square-dry-run";
  return json({ messages, mode, squareMode: square.mode, twilioBackupEnabled: settings.twilioBackupEnabled });
}
