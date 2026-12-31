"use client";

import { useParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { api, money } from "@/lib/client";

type Appt = {
  id: string;
  client_id: string | null;
  title: string;
  services: Array<{ name: string; price_cents: number }>;
};

const METHODS = ["venmo", "cash", "check", "card", "other"] as const;

export default function CheckoutPage() {
  const params = useParams<{ id: string }>();
  const [appt, setAppt] = useState<Appt | null>(null);
  const [kind, setKind] = useState("appointment");
  const [price, setPrice] = useState("0");
  const [discount, setDiscount] = useState("0");
  const [tip, setTip] = useState("0");
  const [credit, setCredit] = useState("0");
  const [method, setMethod] = useState<(typeof METHODS)[number]>("venmo");
  const [split, setSplit] = useState(false);
  const [secondMethod, setSecondMethod] = useState<(typeof METHODS)[number]>("cash");
  const [secondAmount, setSecondAmount] = useState("0");
  const [cancelFee, setCancelFee] = useState(1000);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    Promise.all([
      api<{ appointment: Appt }>(`/api/appointments/${params.id}`),
      api<{ settings: { cancelFeeCents: number } }>("/api/auth/me"),
    ]).then(([data, me]) => {
      setAppt(data.appointment);
      const total = data.appointment.services.reduce((sum, s) => sum + s.price_cents, 0);
      setPrice((total / 100).toFixed(2));
      setCancelFee(me.settings.cancelFeeCents);
    });
  }, [params.id]);

  const dueCents = useMemo(() => {
    const p = Math.round(Number(price) * 100) || 0;
    const d = Math.round(Number(discount) * 100) || 0;
    const t = Math.round(Number(tip) * 100) || 0;
    const c = Math.round(Number(credit) * 100) || 0;
    return Math.max(0, p - d + t - c);
  }, [price, discount, tip, credit]);

  async function submit() {
    if (!appt) return;
    setBusy(true);
    setError("");
    const priceCents = kind === "trade" ? 0 : Math.round(Number(price) * 100) || 0;
    const discountCents = Math.round(Number(discount) * 100) || 0;
    const tipCents = Math.round(Number(tip) * 100) || 0;
    const creditCents = Math.round(Number(credit) * 100) || 0;
    const second = split ? Math.round(Number(secondAmount) * 100) || 0 : 0;
    const first = Math.max(0, dueCents - second);
    const payments =
      kind === "trade"
        ? []
        : [
            { method, amountCents: first },
            ...(split && second > 0 ? [{ method: secondMethod, amountCents: second }] : []),
          ].filter((p) => p.amountCents > 0);
    try {
      await api(`/api/appointments/${appt.id}/checkout`, {
        method: "POST",
        body: JSON.stringify({
          kind,
          priceCents,
          discountCents,
          tipCents,
          creditRedeemedCents: creditCents,
          payments,
        }),
      });
      window.location.href = `/appointments/${appt.id}`;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Checkout failed");
      setBusy(false);
    }
  }

  if (!appt) return <div className="card muted">Loading…</div>;

  return (
    <div className="stack">
      <h1 className="display" style={{ margin: 0, fontSize: 28 }}>
        Checkout
      </h1>
      <div className="card muted">{appt.title}</div>
      {error ? <div className="banner banner-dry">{error}</div> : null}
      <div className="card">
        <label className="field">
          <span>Type</span>
          <select
            value={kind}
            onChange={(e) => {
              const next = e.target.value;
              setKind(next);
              if (next === "trade") setPrice("0");
              if (next === "cancellation_fee" || next === "no_show_fee") setPrice((cancelFee / 100).toFixed(2));
            }}
          >
            <option value="appointment">Appointment</option>
            <option value="trade">$0 trade / gift visit</option>
            <option value="cancellation_fee">Cancellation fee</option>
            <option value="no_show_fee">No-show fee</option>
          </select>
        </label>
        <label className="field">
          <span>Price</span>
          <input value={price} onChange={(e) => setPrice(e.target.value)} inputMode="decimal" />
        </label>
        <label className="field">
          <span>Discount</span>
          <input value={discount} onChange={(e) => setDiscount(e.target.value)} inputMode="decimal" />
        </label>
        <label className="field">
          <span>Tip</span>
          <input value={tip} onChange={(e) => setTip(e.target.value)} inputMode="decimal" />
        </label>
        <label className="field">
          <span>Credit redeemed</span>
          <input value={credit} onChange={(e) => setCredit(e.target.value)} inputMode="decimal" />
        </label>
        {kind !== "trade" ? (
          <>
            <label className="field">
              <span>Payment method</span>
              <select value={method} onChange={(e) => setMethod(e.target.value as (typeof METHODS)[number])}>
                {METHODS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </label>
            <label className="row" style={{ minHeight: 48 }}>
              <input type="checkbox" checked={split} onChange={(e) => setSplit(e.target.checked)} />
              Split across two methods
            </label>
            {split ? (
              <>
                <label className="field">
                  <span>Second method</span>
                  <select value={secondMethod} onChange={(e) => setSecondMethod(e.target.value as (typeof METHODS)[number])}>
                    {METHODS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span>Second amount</span>
                  <input value={secondAmount} onChange={(e) => setSecondAmount(e.target.value)} inputMode="decimal" />
                </label>
              </>
            ) : null}
          </>
        ) : null}
        <div className="spread" style={{ marginBottom: 12 }}>
          <strong>Amount to collect</strong>
          <strong>{money(kind === "trade" ? 0 : dueCents)}</strong>
        </div>
        <button className="btn" style={{ width: "100%" }} disabled={busy} onClick={submit}>
          {busy ? "Saving…" : "Record checkout"}
        </button>
      </div>
    </div>
  );
}
