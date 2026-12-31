import { requireApiUser } from "@/lib/auth";
import { json, readJson } from "@/lib/http";
import { handleInboundSms } from "@/lib/sms";
import { twilioConfigured } from "@/lib/settings";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const user = await requireApiUser(request);
  if (user instanceof Response) return user;
  if (twilioConfigured()) return json({ error: "Simulation is only available in SMS dry-run mode" }, 400);
  const body = await readJson<{ phone?: string; body?: string }>(request);
  if (!body.phone || !body.body) return json({ error: "Phone and message are required" }, 400);
  const reply = await handleInboundSms(body.phone, body.body);
  return json({ reply });
}
