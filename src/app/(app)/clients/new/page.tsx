"use client";

import { useState } from "react";
import { api } from "@/lib/client";

export default function NewClientPage() {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [notes, setNotes] = useState("");
  const [smsConsent, setSmsConsent] = useState(false);
  const [error, setError] = useState("");

  async function save() {
    try {
      const result = await api<{ id: string }>("/api/clients", {
        method: "POST",
        body: JSON.stringify({ name, phone, email, notes, smsConsent }),
      });
      window.location.href = `/clients/${result.id}`;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save");
    }
  }

  return (
    <div className="stack">
      <h1 className="display" style={{ margin: 0, fontSize: 28 }}>
        New client
      </h1>
      {error ? <div className="banner banner-dry">{error}</div> : null}
      <div className="card">
        <label className="field"><span>Name</span><input value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label className="field"><span>Phone</span><input value={phone} onChange={(e) => setPhone(e.target.value)} /></label>
        <label className="field"><span>Email</span><input value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label className="field"><span>Notes</span><textarea value={notes} onChange={(e) => setNotes(e.target.value)} /></label>
        <label className="row" style={{ minHeight: 48 }}>
          <input type="checkbox" checked={smsConsent} onChange={(e) => setSmsConsent(e.target.checked)} />
          SMS consent
        </label>
        <button className="btn" style={{ width: "100%" }} onClick={save} disabled={!name.trim()}>
          Save client
        </button>
      </div>
    </div>
  );
}
