import { requireApiUser } from "@/lib/auth";
import { toCsv } from "@/lib/csv";
import { sql } from "@/lib/db";
import { centsToDollars } from "@/lib/money";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = await requireApiUser(request);
  if (user instanceof Response) return user;
  const kind = new URL(request.url).searchParams.get("kind") || "income";
  if (kind === "expenses") {
    const rows = await sql<{
      occurred_on: string;
      vendor: string;
      category: string;
      amount_cents: number;
      notes: string;
    }>("select occurred_on::text, vendor, category, amount_cents, notes from expenses order by occurred_on");
    const csv = toCsv(
      ["date", "vendor", "category", "amount", "notes"],
      rows.map((r) => [r.occurred_on, r.vendor, r.category, centsToDollars(r.amount_cents), r.notes]),
    );
    return csvResponse(csv, "expenses.csv");
  }
  const rows = await sql<{
    occurred_on: string;
    description: string;
    kind: string;
    price_cents: number;
    discount_cents: number;
    tip_cents: number;
    client_name: string | null;
  }>(
    `select i.occurred_on::text, i.description, i.kind, i.price_cents, i.discount_cents, i.tip_cents, c.name as client_name
     from income i left join clients c on c.id = i.client_id
     order by i.occurred_on`,
  );
  const csv = toCsv(
    ["date", "description", "kind", "client", "price", "discount", "tip"],
    rows.map((r) => [
      r.occurred_on,
      r.description,
      r.kind,
      r.client_name ?? "",
      centsToDollars(r.price_cents),
      centsToDollars(r.discount_cents),
      centsToDollars(r.tip_cents),
    ]),
  );
  return csvResponse(csv, "income.csv");
}

function csvResponse(csv: string, filename: string) {
  return new Response(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${filename}"`,
      "cache-control": "private, no-store",
    },
  });
}
