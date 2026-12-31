import { requireApiUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import { json, readJson } from "@/lib/http";
import { newId } from "@/lib/ids";
import { getSettings } from "@/lib/settings";
import { todayInTz } from "@/lib/tz";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = await requireApiUser(request);
  if (user instanceof Response) return user;
  const transfers = await sql("select id, occurred_on::text, amount_cents, kind, description from transfers order by occurred_on desc");
  return json({ transfers });
}

export async function POST(request: Request) {
  const user = await requireApiUser(request);
  if (user instanceof Response) return user;
  const body = await readJson<{
    date?: string;
    amountCents?: number;
    kind?: string;
    description?: string;
  }>(request);
  if (!body.amountCents) return json({ error: "Amount is required" }, 400);
  const settings = await getSettings();
  const id = newId();
  await sql(
    "insert into transfers (id, occurred_on, amount_cents, kind, description) values ($1,$2,$3,$4,$5)",
    [
      id,
      body.date || todayInTz(settings.timezone),
      body.amountCents,
      body.kind || "owner_draw",
      body.description?.trim() || "",
    ],
  );
  return json({ id });
}
