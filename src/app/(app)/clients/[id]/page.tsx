"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { api, money } from "@/lib/client";

function formatPhone(phone: string) {
  const digits = phone.replace(/\D/g, "");
  const local = digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
  if (local.length === 10) return `(${local.slice(0, 3)}) ${local.slice(3, 6)}-${local.slice(6)}`;
  return phone;
}

type Detail = {
  client: {
    id: string;
    name: string;
    phone: string;
    email: string;
    notes: string;
    sms_consent: boolean;
    sms_consent_at: string | null;
    sms_opt_out: boolean;
    credit_cents: number;
  };
  stats: { visits: number; spend_cents: number };
  visits: Array<{ id: string; title: string; start_at: string; status: string; spend_cents: number }>;
  messages: Array<{ id: string; direction: string; kind: string; body: string; status: string; created_at: string }>;
};

export default function ClientDetailPage() {
  const params = useParams<{ id: string }>();
  const [data, setData] = useState<Detail | null>(null);
  const [notes, setNotes] = useState("");
  const [timezone, setTimezone] = useState("America/Denver");

  async function load() {
    const [detail, me] = await Promise.all([
      api<Detail>(`/api/clients/${params.id}`),
      api<{ settings: { timezone: string } }>("/api/auth/me"),
    ]);
    setData(detail);
    setNotes(detail.client.notes);
    setTimezone(me.settings.timezone);
  }

  useEffect(() => {
    load().catch(() => undefined);
  }, [params.id]);

  if (!data) return <div className="card muted">Loading…</div>;
  const { client, stats } = data;

  return (
    <div className="stack">
      <h1 className="display" style={{ margin: 0, fontSize: 28 }}>
        {client.name}
      </h1>
      <div className="card stack">
        <div>{client.phone ? formatPhone(client.phone) : "No phone"}</div>
        <div className="muted">{client.email || "No email"}</div>
        <div className="spread">
          <span>{stats.visits} visits</span>
          <strong>{money(stats.spend_cents)} lifetime</strong>
        </div>
        <div>Credit balance: {money(client.credit_cents)}</div>
        <div className="muted">
          SMS: {client.sms_opt_out ? "opted out" : client.sms_consent ? `consented ${client.sms_consent_at ? new Date(client.sms_consent_at).toLocaleDateString() : ""}` : "no consent"}
        </div>
        <label className="field">
          <span>Notes</span>
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} />
        </label>
        <button
          className="btn btn-secondary"
          onClick={() =>
            api(`/api/clients/${client.id}`, { method: "PATCH", body: JSON.stringify({ notes }) }).then(load)
          }
        >
          Save notes
        </button>
        {!client.sms_consent ? (
          <button
            className="btn"
            onClick={() =>
              api(`/api/clients/${client.id}`, { method: "PATCH", body: JSON.stringify({ smsConsent: true }) }).then(load)
            }
          >
            Record SMS consent
          </button>
        ) : null}
      </div>
      <h2 style={{ margin: 0 }}>Visit history</h2>
      {data.visits.map((visit) => (
        <Link key={visit.id} href={`/appointments/${visit.id}`} className="card" style={{ textDecoration: "none", color: "inherit" }}>
          <div className="spread">
            <strong>{visit.title}</strong>
            <span>{money(Number(visit.spend_cents))}</span>
          </div>
          <div className="muted">
            {new Date(visit.start_at).toLocaleString("en-US", {
              timeZone: timezone,
              month: "short",
              day: "numeric",
              hour: "numeric",
              minute: "2-digit",
            })}{" "}
            · {visit.status}
          </div>
        </Link>
      ))}
      <h2 style={{ margin: 0 }}>Message log</h2>
      {data.messages.length === 0 ? <div className="card muted">No messages yet.</div> : null}
      {data.messages.map((message) => (
        <div key={message.id} className="card">
          <div className="spread">
            <strong>{message.kind}</strong>
            <span className="muted">{message.status}</span>
          </div>
          <div>{message.body}</div>
        </div>
      ))}
    </div>
  );
}
