"use client";

import { useState } from "react";

const KINDS = [
  { id: "square_clients", label: "Square customer directory" },
  { id: "square_services", label: "Square service library" },
  { id: "square_appointments", label: "Square appointment history (no money)" },
  { id: "historical", label: "Old sheet (kind, description, amount, date)" },
  { id: "historical_income", label: "Old sheet income only (description, amount, date)" },
  { id: "historical_expense", label: "Old sheet expenses only (description, amount, date)" },
];

export default function ImportPage() {
  const [kind, setKind] = useState("square_clients");
  const [file, setFile] = useState<File | null>(null);
  const [summary, setSummary] = useState("");
  const [error, setError] = useState("");

  async function run() {
    if (!file) return;
    setError("");
    const form = new FormData();
    form.set("kind", kind);
    form.set("file", file);
    const response = await fetch("/api/import", { method: "POST", body: form });
    const data = await response.json();
    if (!response.ok) setError(data.error || "Import failed");
    else setSummary(data.summary);
  }

  return (
    <div className="stack">
      <h1 className="display" style={{ margin: 0, fontSize: 28 }}>
        Import
      </h1>
      <div className="card stack">
        <p className="muted" style={{ margin: 0 }}>
          Square customers merge by phone. Square appointment history imports visits only, never money. The old sheet import records income and expenses, matches clients by first name when that name is unique, and reads Venmo, cash, or check from the description.
        </p>
        <label className="field">
          <span>Import type</span>
          <select value={kind} onChange={(e) => setKind(e.target.value)}>
            {KINDS.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>CSV file</span>
          <input type="file" accept=".csv,text/csv" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        </label>
        <button className="btn" onClick={run} disabled={!file}>
          Run import
        </button>
        {error ? <div className="banner banner-dry">{error}</div> : null}
        {summary ? <div className="banner banner-sample">{summary}</div> : null}
      </div>
    </div>
  );
}
