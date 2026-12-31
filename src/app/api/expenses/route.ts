import { requireApiUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import { json } from "@/lib/http";
import { newId } from "@/lib/ids";
import { dollarsToCents } from "@/lib/money";
import { sniffReceiptImage } from "@/lib/receipt";
import { getSettings } from "@/lib/settings";
import { todayInTz } from "@/lib/tz";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = await requireApiUser(request);
  if (user instanceof Response) return user;
  const rows = await sql(
    `select id, amount_cents, occurred_on::text, vendor, category, notes, historical,
            (receipt_bytes is not null) as has_receipt
     from expenses order by occurred_on desc, created_at desc limit 200`,
  );
  return json({ expenses: rows });
}

export async function POST(request: Request) {
  const user = await requireApiUser(request);
  if (user instanceof Response) return user;
  const form = await request.formData();
  const settings = await getSettings();
  const amount = dollarsToCents(String(form.get("amount") ?? "0"));
  if (amount <= 0) return json({ error: "Amount is required" }, 400);
  const file = form.get("receipt");
  let bytes: Buffer | null = null;
  let mime: string | null = null;
  if (file instanceof File && file.size > 0) {
    if (file.size > 2_000_000) return json({ error: "Receipt photo must be under 2 MB" }, 400);
    bytes = Buffer.from(await file.arrayBuffer());
    mime = sniffReceiptImage(bytes);
    if (!mime) return json({ error: "Receipt must be a photo" }, 400);
  }
  const id = newId();
  await sql(
    `insert into expenses (id, amount_cents, occurred_on, vendor, category, notes, receipt_bytes, receipt_mime)
     values ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [
      id,
      amount,
      String(form.get("date") || todayInTz(settings.timezone)),
      String(form.get("vendor") || ""),
      String(form.get("category") || "Other"),
      String(form.get("notes") || ""),
      bytes,
      mime,
    ],
  );
  return json({ id });
}
