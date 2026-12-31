"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api, money } from "@/lib/client";

type Report = {
  label: string;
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
  transfers: Array<{ id: string; occurred_on: string; amount_cents: number; kind: string; description: string }>;
};

export default function MoneyPage() {
  const [period, setPeriod] = useState<"month" | "year" | "all">("month");
  const [report, setReport] = useState<Report | null>(null);
  const [tithingPaid, setTithingPaid] = useState("");
  const year = new Date().getFullYear();
  const month = new Date().getMonth() + 1;

  async function load(next = period) {
    const data = await api<{ report: Report }>(`/api/reports?period=${next}&year=${year}&month=${month}`);
    setReport(data.report);
    setTithingPaid((data.report.tithingPaidCents / 100).toFixed(2));
  }

  useEffect(() => {
    load().catch(() => undefined);
  }, [period]);

  return (
    <div className="stack">
      <h1 className="display" style={{ margin: 0, fontSize: 28 }}>
        Money
      </h1>
      <div className="row">
        {(["month", "year", "all"] as const).map((item) => (
          <button key={item} className={`chip ${period === item ? "on" : ""}`} onClick={() => setPeriod(item)}>
            {item === "all" ? "All time" : item}
          </button>
        ))}
      </div>
      <div className="row">
        <Link href="/money/expense" className="btn" style={{ flex: 1 }}>
          Add expense
        </Link>
        <Link href="/money/income" className="btn btn-secondary" style={{ flex: 1 }}>
          Add income
        </Link>
      </div>
      {report ? (
        <>
          <div className="card stack">
            <div className="muted">{report.label}</div>
            <div className="spread"><span>Appointments</span><strong>{report.appointmentCount}</strong></div>
            <div className="spread"><span>Service revenue</span><strong>{money(report.serviceRevenueCents)}</strong></div>
            <div className="spread"><span>Tips</span><strong>{money(report.tipCents)}</strong></div>
            <div className="spread"><span>Revenue</span><strong>{money(report.revenueCents)}</strong></div>
            <div className="spread"><span>Expenses</span><strong>{money(report.expenseCents)}</strong></div>
            <div className="spread"><span>Net income</span><strong>{money(report.netCents)}</strong></div>
            <div className="spread"><span>Monthly average net</span><strong>{money(report.monthlyAverageNetCents)}</strong></div>
            <div className="spread"><span>Tithing 10% of net</span><strong>{money(report.tithingCents)}</strong></div>
            <p className="muted" style={{ margin: 0, fontSize: 13 }}>
              Tithing is informational and is not deducted from net income.
            </p>
          </div>
          <div className="card stack">
            <strong>Expenses by category</strong>
            {report.expensesByCategory.length === 0 ? <div className="muted">None in this period.</div> : null}
            {report.expensesByCategory.map((row) => (
              <div key={row.category} className="spread">
                <span>{row.category}</span>
                <span>{money(row.amount_cents)}</span>
              </div>
            ))}
          </div>
          <div className="card">
            <label className="field">
              <span>Tithing paid in {year}</span>
              <input value={tithingPaid} onChange={(e) => setTithingPaid(e.target.value)} />
            </label>
            <button
              className="btn btn-secondary"
              style={{ width: "100%" }}
              onClick={() =>
                api("/api/reports", {
                  method: "POST",
                  body: JSON.stringify({ year, amountCents: Math.round(Number(tithingPaid) * 100) || 0 }),
                }).then(() => load())
              }
            >
              Save tithing paid
            </button>
          </div>
          <div className="card stack">
            <strong>Non-P&amp;L items</strong>
            <p className="muted" style={{ margin: 0, fontSize: 13 }}>
              Bank transfers and owner draws are listed here and stay out of profit and loss.
            </p>
            {report.transfers.map((row) => (
              <div key={row.id} className="spread">
                <span>
                  {row.occurred_on} · {row.description || row.kind}
                </span>
                <span>{money(row.amount_cents)}</span>
              </div>
            ))}
            <Link href="/money/transfer" className="btn btn-ghost">
              Record transfer or draw
            </Link>
          </div>
          <div className="row">
            <a className="btn btn-ghost" style={{ flex: 1 }} href="/api/export?kind=income">
              Export income
            </a>
            <a className="btn btn-ghost" style={{ flex: 1 }} href="/api/export?kind=expenses">
              Export expenses
            </a>
          </div>
        </>
      ) : (
        <div className="card muted">Loading report…</div>
      )}
    </div>
  );
}
