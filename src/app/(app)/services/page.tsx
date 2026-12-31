"use client";

import { useEffect, useState } from "react";
import { api, money } from "@/lib/client";

type Service = {
  id: string;
  name: string;
  default_price_cents: number;
  duration_minutes: number;
  active: boolean;
};

export default function ServicesPage() {
  const [services, setServices] = useState<Service[]>([]);
  const [name, setName] = useState("");
  const [price, setPrice] = useState("50");
  const [duration, setDuration] = useState("60");

  async function load() {
    const data = await api<{ services: Service[] }>("/api/services");
    setServices(data.services);
  }

  useEffect(() => {
    load().catch(() => undefined);
  }, []);

  async function add() {
    await api("/api/services", {
      method: "POST",
      body: JSON.stringify({
        name,
        priceCents: Math.round(Number(price) * 100),
        durationMinutes: Number(duration),
      }),
    });
    setName("");
    await load();
  }

  return (
    <div className="stack">
      <h1 className="display" style={{ margin: 0, fontSize: 28 }}>
        Services
      </h1>
      <div className="card">
        <label className="field"><span>Name</span><input value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label className="field"><span>Default price</span><input value={price} onChange={(e) => setPrice(e.target.value)} /></label>
        <label className="field"><span>Duration (minutes)</span><input value={duration} onChange={(e) => setDuration(e.target.value)} /></label>
        <button className="btn" style={{ width: "100%" }} onClick={add} disabled={!name.trim()}>
          Add service
        </button>
      </div>
      {services.map((service) => (
        <div key={service.id} className="card">
          <div className="spread">
            <strong>{service.name}</strong>
            <span>{money(service.default_price_cents)}</span>
          </div>
          <div className="muted">{service.duration_minutes} min</div>
          <div className="row" style={{ marginTop: 8 }}>
            <button
              className="btn btn-ghost"
              onClick={() => {
                const next = prompt("Price", String(service.default_price_cents / 100));
                if (!next) return;
                api("/api/services", {
                  method: "PATCH",
                  body: JSON.stringify({ id: service.id, priceCents: Math.round(Number(next) * 100) }),
                }).then(load);
              }}
            >
              Edit price
            </button>
            <button
              className="btn btn-ghost"
              onClick={() => {
                const next = prompt("Duration minutes", String(service.duration_minutes));
                if (!next) return;
                api("/api/services", {
                  method: "PATCH",
                  body: JSON.stringify({ id: service.id, durationMinutes: Number(next) }),
                }).then(load);
              }}
            >
              Edit duration
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
