"use client";

import { useState } from "react";
import { api } from "@/lib/client";

export default function TransferPage() {
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [kind, setKind] = useState("owner_draw");
  const [description, setDescription] = useState("");
  const [error, setError] = useState("");

  async function save() {
    try {
      await api("/api/transfers", {
        method: "POST",
        body: JSON.stringify({
          date,
          amountCents: Math.round(Number(amount) * 100),
          kind,
          description,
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
        Transfer or draw
      </h1>
      {error ? <div className="banner banner-dry">{error}</div> : null}
      <div className="card">
        <label className="field"><span>Amount</span><input value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
        <label className="field"><span>Date</span><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
        <label className="field">
          <span>Type</span>
          <select value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="owner_draw">Owner draw</option>
            <option value="bank_transfer">Bank transfer</option>
            <option value="other">Other</option>
          </select>
        </label>
        <label className="field"><span>Description</span><input value={description} onChange={(e) => setDescription(e.target.value)} /></label>
        <button className="btn" style={{ width: "100%" }} onClick={save} disabled={!amount}>
          Save
        </button>
      </div>
    </div>
  );
}
