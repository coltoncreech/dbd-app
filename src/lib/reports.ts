import { sql } from "./db";
import { monthRange } from "./tz";

export type ReportPeriod = "month" | "year" | "all";

export type Report = {
  period: ReportPeriod;
  label: string;
  start: string | null;
  end: string | null;
  appointmentCount: number;
  serviceRevenueCents: number;
  tipCents: number;
  revenueCents: number;
  expenseCents: number;
  expensesByCategory: Array<{ category: string; amount_cents: number }>;
  netCents: number;
  monthlyAverageNetCents: number;
  tithingCents: number;
  tithingPaidCents: number;
  transfers: Array<{
    id: string;
    occurred_on: string;
    amount_cents: number;
    kind: string;
    description: string;
  }>;
};

export async function buildReport(opts: {
  period: ReportPeriod;
  year?: number;
  month?: number;
}): Promise<Report> {
  const now = new Date();
  let start: string | null = null;
  let end: string | null = null;
  let label = "All time";
  if (opts.period === "month") {
    const year = opts.year ?? now.getFullYear();
    const month = opts.month ?? now.getMonth() + 1;
    const range = monthRange(year, month);
    start = range.start;
    end = range.end;
    label = new Date(year, month - 1, 1).toLocaleString("en-US", { month: "long", year: "numeric" });
  } else if (opts.period === "year") {
    const year = opts.year ?? now.getFullYear();
    start = `${year}-01-01`;
    end = `${year}-12-31`;
    label = String(year);
  }

  const incomeWhere = start ? "occurred_on >= $1 and occurred_on <= $2" : "true";
  const incomeParams = start ? [start, end] : [];

  const income = await sql<{
    service: string;
    tips: string;
    credit: string;
  }>(
    `select
        coalesce(sum(price_cents - discount_cents - credit_redeemed_cents), 0)::text as service,
        coalesce(sum(tip_cents), 0)::text as tips,
        coalesce(sum(credit_redeemed_cents), 0)::text as credit
     from income where ${incomeWhere}`,
    incomeParams,
  );

  const expenses = await sql<{ category: string; amount: string }>(
    `select category, coalesce(sum(amount_cents), 0)::text as amount
     from expenses where ${incomeWhere}
     group by category
     order by category`,
    incomeParams,
  );

  const apptWhere = start
    ? "start_at >= $1::date and start_at < ($2::date + interval '1 day')"
    : "true";
  const appointments = await sql<{ n: string }>(
    `select count(*)::text as n from appointments
     where status = 'completed' and imported_history = false and ${apptWhere}`,
    incomeParams,
  );
  const imported = await sql<{ n: string }>(
    `select count(*)::text as n from appointments
     where imported_history = true and status <> 'cancelled' and ${apptWhere}`,
    incomeParams,
  );

  const transfers = await sql<{
    id: string;
    occurred_on: string;
    amount_cents: number;
    kind: string;
    description: string;
  }>(
    `select id, occurred_on::text, amount_cents, kind, description
     from transfers where ${incomeWhere}
     order by occurred_on desc`,
    incomeParams,
  );

  const serviceRevenueCents = Number(income[0]?.service ?? 0);
  const tipCents = Number(income[0]?.tips ?? 0);
  const revenueCents = serviceRevenueCents + tipCents;
  const expenseCents = expenses.reduce((sum, row) => sum + Number(row.amount), 0);
  const netCents = revenueCents - expenseCents;

  let months = 1;
  if (opts.period === "all") {
    const span = await sql<{ min: string | null; max: string | null }>(
      `select min(d)::text as min, max(d)::text as max from (
         select occurred_on as d from income
         union all
         select occurred_on as d from expenses
       ) t`,
    );
    if (span[0]?.min && span[0]?.max) {
      const a = new Date(span[0].min);
      const b = new Date(span[0].max);
      months = Math.max(1, (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth()) + 1);
    }
  } else if (opts.period === "year") {
    const year = opts.year ?? now.getFullYear();
    months = year === now.getFullYear() ? now.getMonth() + 1 : 12;
  }

  const yearForTithing = opts.year ?? now.getFullYear();
  const paid = await sql<{ amount_cents: number }>(
    "select amount_cents from tithing_paid where year = $1",
    [yearForTithing],
  );

  return {
    period: opts.period,
    label,
    start,
    end,
    appointmentCount: Number(appointments[0]?.n ?? 0) + Number(imported[0]?.n ?? 0),
    serviceRevenueCents,
    tipCents,
    revenueCents,
    expenseCents,
    expensesByCategory: expenses.map((row) => ({
      category: row.category,
      amount_cents: Number(row.amount),
    })),
    netCents,
    monthlyAverageNetCents: Math.round(netCents / months),
    tithingCents: netCents > 0 ? Math.round(netCents * 0.1) : 0,
    tithingPaidCents: paid[0]?.amount_cents ?? 0,
    transfers,
  };
}
