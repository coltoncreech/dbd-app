import { requireApiUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import { json, readJson } from "@/lib/http";
import { importSquareCatalog, squareStatus } from "@/lib/square";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = await requireApiUser(request);
  if (user instanceof Response) return user;
  const catalog = await sql("select * from square_catalog_services order by name");
  const services = await sql(
    "select id, name, square_variation_id, square_item_name from services order by name",
  );
  return json({ catalog, services, square: await squareStatus() });
}

export async function POST(request: Request) {
  const user = await requireApiUser(request);
  if (user instanceof Response) return user;
  const status = await squareStatus();
  if (status.mode !== "live") return json({ error: "Square is in dry-run until it is connected." }, 400);
  const count = await importSquareCatalog();
  return json({ count });
}

export async function PATCH(request: Request) {
  const user = await requireApiUser(request);
  if (user instanceof Response) return user;
  const body = await readJson<{ serviceId?: string; variationId?: string | null }>(request);
  if (!body.serviceId) return json({ error: "Service is required" }, 400);
  if (!body.variationId) {
    await sql(
      "update services set square_variation_id = null, square_variation_version = null, square_item_name = null where id = $1",
      [body.serviceId],
    );
    return json({ ok: true });
  }
  const catalog = await sql<{ name: string; version: string | number }>(
    "select name, version from square_catalog_services where variation_id = $1",
    [body.variationId],
  );
  if (!catalog[0]) return json({ error: "Square service not found" }, 404);
  await sql(
    "update services set square_variation_id = $1, square_variation_version = $2, square_item_name = $3 where id = $4",
    [body.variationId, Number(catalog[0].version), catalog[0].name, body.serviceId],
  );
  return json({ ok: true });
}
