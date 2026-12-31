"use client";

import { useState } from "react";

const CATEGORIES = ["Supplies", "Equipment", "Education/Classes", "Licensing", "Gifts", "Other"];

export default function ExpensePage() {
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [vendor, setVendor] = useState("");
  const [category, setCategory] = useState("Supplies");
  const [notes, setNotes] = useState("");
  const [receipt, setReceipt] = useState<File | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    setError("");
    const form = new FormData();
    form.set("amount", amount);
    form.set("date", date);
    form.set("vendor", vendor);
    form.set("category", category);
    form.set("notes", notes);
    if (receipt) form.set("receipt", receipt);
    const response = await fetch("/api/expenses", { method: "POST", body: form });
    const data = await response.json();
    if (!response.ok) {
      setError(data.error || "Could not save");
      setBusy(false);
      return;
    }
    window.location.href = "/money";
  }

  return (
    <div className="stack">
      <h1 className="display" style={{ margin: 0, fontSize: 28 }}>
        Add expense
      </h1>
      {error ? <div className="banner banner-dry">{error}</div> : null}
      <div className="card">
        <label className="field"><span>Amount</span><input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" /></label>
        <label className="field"><span>Date</span><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
        <label className="field"><span>Vendor / description</span><input value={vendor} onChange={(e) => setVendor(e.target.value)} /></label>
        <label className="field">
          <span>Category</span>
          <select value={category} onChange={(e) => setCategory(e.target.value)}>
            {CATEGORIES.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        </label>
        <label className="field"><span>Notes</span><textarea value={notes} onChange={(e) => setNotes(e.target.value)} /></label>
        <label className="field">
          <span>Receipt photo</span>
          <input type="file" accept="image/*" capture="environment" onChange={(e) => setReceipt(e.target.files?.[0] ?? null)} />
        </label>
        <button className="btn" style={{ width: "100%" }} disabled={busy || !amount} onClick={save}>
          {busy ? "Saving…" : "Save expense"}
        </button>
      </div>
    </div>
  );
}
