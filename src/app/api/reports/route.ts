import { requireApiUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import { json, readJson } from "@/lib/http";
import { buildReport, type ReportPeriod } from "@/lib/reports";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = await requireApiUser(request);
  if (user instanceof Response) return user;
  const url = new URL(request.url);
  const period = (url.searchParams.get("period") || "month") as ReportPeriod;
  const year = url.searchParams.get("year") ? Number(url.searchParams.get("year")) : undefined;
  const month = url.searchParams.get("month") ? Number(url.searchParams.get("month")) : undefined;
  const report = await buildReport({ period, year, month });
  return json({ report });
}

export async function POST(request: Request) {
  const user = await requireApiUser(request);
  if (user instanceof Response) return user;
  const body = await readJson<{ year?: number; amountCents?: number }>(request);
  if (!body.year) return json({ error: "Year is required" }, 400);
  await sql(
    `insert into tithing_paid (year, amount_cents, updated_at) values ($1,$2,now())
     on conflict (year) do update set amount_cents = excluded.amount_cents, updated_at = now()`,
    [body.year, body.amountCents ?? 0],
  );
  return json({ ok: true });
}
