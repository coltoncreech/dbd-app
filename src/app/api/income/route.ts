import { requireApiUser } from "@/lib/auth";
import { sql, withTx } from "@/lib/db";
import { json, readJson } from "@/lib/http";
import { newId } from "@/lib/ids";
import { getSettings } from "@/lib/settings";
import { todayInTz } from "@/lib/tz";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = await requireApiUser(request);
  if (user instanceof Response) return user;
  const rows = await sql(
    `select i.*, c.name as client_name
     from income i left join clients c on c.id = i.client_id
     order by i.occurred_on desc, i.created_at desc
     limit 200`,
  );
  return json({ income: rows });
}

export async function POST(request: Request) {
  const user = await requireApiUser(request);
  if (user instanceof Response) return user;
  const body = await readJson<{
    kind?: string;
    description?: string;
    date?: string;
    priceCents?: number;
    tipCents?: number;
    clientId?: string;
    payments?: Array<{ method: string; amountCents: number }>;
    notes?: string;
  }>(request);
  const settings = await getSettings();
  const kind = body.kind || "ad_hoc";
  const price = Math.max(0, body.priceCents ?? 0);
  const tip = Math.max(0, body.tipCents ?? 0);
  const payments = body.payments ?? [];
  const paid = payments.reduce((sum, p) => sum + p.amountCents, 0);
  if (paid !== price + tip) return json({ error: "Payments must match the total" }, 400);
  const id = newId();
  await withTx(async (q) => {
    await q(
      `insert into income (id, client_id, kind, description, occurred_on, price_cents, tip_cents, notes)
       values ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [
        id,
        body.clientId || null,
        kind,
        body.description?.trim() || "Income",
        body.date || todayInTz(settings.timezone),
        price,
        tip,
        body.notes ?? "",
      ],
    );
    for (const payment of payments) {
      await q(
        "insert into income_payments (id, income_id, method, amount_cents) values ($1,$2,$3,$4)",
        [newId(), id, payment.method, payment.amountCents],
      );
    }
    if ((kind === "gift_card" || kind === "prepayment") && body.clientId && price > 0) {
      await q("update clients set credit_cents = credit_cents + $1, updated_at = now() where id = $2", [
        price,
        body.clientId,
      ]);
      await q(
        "insert into credit_ledger (id, client_id, delta_cents, income_id, note) values ($1,$2,$3,$4,$5)",
        [newId(), body.clientId, price, id, kind === "gift_card" ? "Gift card sold" : "Prepayment"],
      );
    }
  });
  return json({ id });
}
