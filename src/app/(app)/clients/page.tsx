"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api, money } from "@/lib/client";

function formatPhone(phone: string) {
  const digits = phone.replace(/\D/g, "");
  const local = digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
  if (local.length === 10) return `(${local.slice(0, 3)}) ${local.slice(3, 6)}-${local.slice(6)}`;
  return phone;
}

type Client = {
  id: string;
  name: string;
  phone: string;
  visits: number;
  spend_cents: number;
  sms_consent: boolean;
  sms_opt_out: boolean;
};

export default function ClientsPage() {
  const [q, setQ] = useState("");
  const [clients, setClients] = useState<Client[]>([]);

  async function load(query = q) {
    const data = await api<{ clients: Client[] }>(`/api/clients?q=${encodeURIComponent(query)}`);
    setClients(data.clients);
  }

  useEffect(() => {
    load("").catch(() => undefined);
  }, []);

  return (
    <div className="stack">
      <div className="spread">
        <h1 className="display" style={{ margin: 0, fontSize: 28 }}>
          Clients
        </h1>
        <Link href="/clients/new" className="btn" style={{ minHeight: 44 }}>
          Add
        </Link>
      </div>
      <input
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          load(e.target.value).catch(() => undefined);
        }}
        placeholder="Search name or phone"
        style={{ minHeight: 48, borderRadius: 14, border: "1px solid var(--line)", padding: "0 12px" }}
      />
      {clients.map((client) => (
        <Link key={client.id} href={`/clients/${client.id}`} className="card" style={{ textDecoration: "none", color: "inherit" }}>
          <div className="spread">
            <strong>{client.name}</strong>
            <span>{money(Number(client.spend_cents))}</span>
          </div>
          <div className="muted">
            {client.phone ? formatPhone(client.phone) : "No phone"} · {client.visits} visits
            {client.sms_opt_out ? " · opted out" : client.sms_consent ? " · texts on" : " · no SMS consent"}
          </div>
        </Link>
      ))}
    </div>
  );
}
