import { requireApiUser } from "@/lib/auth";
import { sql, withTx } from "@/lib/db";
import { json, readJson } from "@/lib/http";
import { newId } from "@/lib/ids";
import { getAppointment } from "@/lib/queries";
import { getSettings } from "@/lib/settings";
import { formatDateInTz } from "@/lib/tz";

export const dynamic = "force-dynamic";

type Payment = { method: string; amountCents: number };

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireApiUser(request);
  if (user instanceof Response) return user;
  const { id } = await context.params;
  const appointment = await getAppointment(id);
  if (!appointment) return json({ error: "Not found" }, 404);
  if (appointment.checked_out) return json({ error: "Already checked out" }, 409);

  const body = await readJson<{
    kind?: string;
    priceCents?: number;
    discountCents?: number;
    tipCents?: number;
    creditRedeemedCents?: number;
    payments?: Payment[];
    notes?: string;
  }>(request);

  const kind = body.kind || "appointment";
  const price = Math.max(0, body.priceCents ?? 0);
  const discount = Math.max(0, body.discountCents ?? 0);
  const tip = Math.max(0, body.tipCents ?? 0);
  const credit = Math.max(0, body.creditRedeemedCents ?? 0);
  const payments = body.payments ?? [];
  const due = price - discount + tip;
  const paid = payments.reduce((sum, p) => sum + p.amountCents, 0) + credit;
  if (kind !== "trade" && paid !== due) {
    return json({ error: `Payments must total ${due} cents` }, 400);
  }
  if (credit > 0) {
    if (!appointment.client_id) return json({ error: "Credit needs a client" }, 400);
    const client = await sql<{ credit_cents: number }>("select credit_cents from clients where id = $1", [
      appointment.client_id,
    ]);
    if ((client[0]?.credit_cents ?? 0) < credit) return json({ error: "Not enough client credit" }, 400);
  }

  const settings = await getSettings();
  const occurred = formatDateInTz(new Date(appointment.start_at), settings.timezone);
  const incomeId = newId();

  await withTx(async (q) => {
    await q(
      `insert into income
        (id, appointment_id, client_id, kind, description, occurred_on, price_cents, discount_cents, tip_cents, credit_redeemed_cents, notes)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [
        incomeId,
        id,
        appointment.client_id,
        kind,
        appointment.title,
        occurred,
        price,
        discount,
        tip,
        credit,
        body.notes ?? "",
      ],
    );
    for (const payment of payments) {
      if (payment.amountCents <= 0) continue;
      await q(
        "insert into income_payments (id, income_id, method, amount_cents) values ($1,$2,$3,$4)",
        [newId(), incomeId, payment.method, payment.amountCents],
      );
    }
    if (credit > 0 && appointment.client_id) {
      await q(
        "insert into income_payments (id, income_id, method, amount_cents) values ($1,$2,'credit',$3)",
        [newId(), incomeId, credit],
      );
      await q("update clients set credit_cents = credit_cents - $1, updated_at = now() where id = $2", [
        credit,
        appointment.client_id,
      ]);
      await q(
        "insert into credit_ledger (id, client_id, delta_cents, income_id, note) values ($1,$2,$3,$4,$5)",
        [newId(), appointment.client_id, -credit, incomeId, "Credit redeemed"],
      );
    }
    const status = kind === "no_show_fee" ? "no_show" : kind === "cancellation_fee" ? "cancelled" : "completed";
    await q("update appointments set status = $1, updated_at = now() where id = $2", [status, id]);
  });

  return json({ id: incomeId });
}
