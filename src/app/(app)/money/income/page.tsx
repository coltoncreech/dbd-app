"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/client";

type Client = { id: string; name: string };

export default function IncomePage() {
  const [clients, setClients] = useState<Client[]>([]);
  const [kind, setKind] = useState("ad_hoc");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [tip, setTip] = useState("0");
  const [method, setMethod] = useState("venmo");
  const [clientId, setClientId] = useState("");
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [error, setError] = useState("");

  useEffect(() => {
    api<{ clients: Client[] }>("/api/clients").then((data) => setClients(data.clients));
  }, []);

  async function save() {
    const priceCents = Math.round(Number(amount) * 100) || 0;
    const tipCents = Math.round(Number(tip) * 100) || 0;
    try {
      await api("/api/income", {
        method: "POST",
        body: JSON.stringify({
          kind,
          description,
          date,
          priceCents,
          tipCents,
          clientId: clientId || undefined,
          payments: [{ method, amountCents: priceCents + tipCents }],
        }),
      });
      window.location.href = "/money";
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save");
    }
  }

  return (
    <div className="stack">
      <h1 className="display" style={{ margin: 0, fontSize: 28 }}>
        Add income
      </h1>
      {error ? <div className="banner banner-dry">{error}</div> : null}
      <div className="card">
        <label className="field">
          <span>Type</span>
          <select value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="ad_hoc">Product sale / other</option>
            <option value="gift_card">Gift card sold</option>
            <option value="prepayment">Prepayment</option>
          </select>
        </label>
        <label className="field"><span>Description</span><input value={description} onChange={(e) => setDescription(e.target.value)} /></label>
        <label className="field"><span>Amount</span><input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" /></label>
        <label className="field"><span>Tip</span><input value={tip} onChange={(e) => setTip(e.target.value)} /></label>
        <label className="field"><span>Date</span><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
        <label className="field">
          <span>Payment method</span>
          <select value={method} onChange={(e) => setMethod(e.target.value)}>
            <option value="venmo">Venmo</option>
            <option value="cash">Cash</option>
            <option value="check">Check</option>
            <option value="card">Card</option>
            <option value="other">Other</option>
          </select>
        </label>
        <label className="field">
          <span>Client (needed for gift card or prepayment credit)</span>
          <select value={clientId} onChange={(e) => setClientId(e.target.value)}>
            <option value="">None</option>
            {clients.map((client) => (
              <option key={client.id} value={client.id}>
                {client.name}
              </option>
            ))}
          </select>
        </label>
        <button className="btn" style={{ width: "100%" }} onClick={save} disabled={!amount}>
          Save income
        </button>
      </div>
    </div>
  );
}
