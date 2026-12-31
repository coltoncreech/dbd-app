import { handleInboundSms, verifyTwilioSignature } from "@/lib/sms";
import { twilioConfigured } from "@/lib/settings";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const form = await request.formData();
  const params: Record<string, string> = {};
  for (const [key, value] of form.entries()) params[key] = String(value);

  if (!twilioConfigured()) {
    return new Response("Twilio is not configured", { status: 403 });
  }
  const signature = request.headers.get("x-twilio-signature");
  const url = process.env.TWILIO_WEBHOOK_URL?.trim() || request.url;
  if (!verifyTwilioSignature(url, params, signature)) {
    return new Response("Invalid signature", { status: 403 });
  }

  const reply = await handleInboundSms(params.From || "", params.Body || "");
  const xml = `<?xml version="1.0" encoding="UTF-8"?><Response><Message>${escapeXml(reply)}</Message></Response>`;
  return new Response(xml, { headers: { "content-type": "text/xml" } });
}

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
