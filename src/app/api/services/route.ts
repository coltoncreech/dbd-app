import { requireApiUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import { json, readJson } from "@/lib/http";
import { newId } from "@/lib/ids";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = await requireApiUser(request);
  if (user instanceof Response) return user;
  const services = await sql("select * from services order by name");
  return json({ services });
}

export async function POST(request: Request) {
  const user = await requireApiUser(request);
  if (user instanceof Response) return user;
  const body = await readJson<{ name?: string; priceCents?: number; durationMinutes?: number }>(request);
  const name = body.name?.trim() ?? "";
  if (!name) return json({ error: "Name is required" }, 400);
  const id = newId();
  await sql(
    "insert into services (id, name, default_price_cents, duration_minutes) values ($1,$2,$3,$4)",
    [id, name, body.priceCents ?? 0, body.durationMinutes ?? 60],
  );
  return json({ id });
}

export async function PATCH(request: Request) {
  const user = await requireApiUser(request);
  if (user instanceof Response) return user;
  const body = await readJson<{
    id?: string;
    name?: string;
    priceCents?: number;
    durationMinutes?: number;
    active?: boolean;
  }>(request);
  if (!body.id) return json({ error: "Missing id" }, 400);
  await sql(
    `update services set
       name = coalesce($1, name),
       default_price_cents = coalesce($2, default_price_cents),
       duration_minutes = coalesce($3, duration_minutes),
       active = coalesce($4, active)
     where id = $5`,
    [body.name ?? null, body.priceCents ?? null, body.durationMinutes ?? null, body.active ?? null, body.id],
  );
  return json({ ok: true });
}
