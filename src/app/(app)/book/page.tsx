"use client";

import { useEffect, useMemo, useState } from "react";
import { DayBusy } from "@/components/DayBusy";
import { api } from "@/lib/client";

type Client = { id: string; name: string };
type Service = { id: string; name: string; default_price_cents: number; duration_minutes: number; active: boolean };

export default function BookPage() {
  const [clients, setClients] = useState<Client[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [clientId, setClientId] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [date, setDate] = useState("");
  const [time, setTime] = useState("10:00");
  const [duration, setDuration] = useState(60);
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");
  const [warning, setWarning] = useState("");
  const [savedId, setSavedId] = useState("");
  const [busy, setBusy] = useState(false);
  const [timezone, setTimezone] = useState("America/Denver");

  useEffect(() => {
    Promise.all([
      api<{ clients: Client[] }>("/api/clients"),
      api<{ services: Service[] }>("/api/services"),
      api<{ settings: { timezone: string } }>("/api/auth/me"),
    ]).then(([c, s, me]) => {
      setClients(c.clients);
      setServices(s.services.filter((svc) => svc.active));
      setTimezone(me.settings.timezone);
      setDate(new Intl.DateTimeFormat("en-CA", { timeZone: me.settings.timezone }).format(new Date()));
    });
  }, []);

  const autoDuration = useMemo(
    () => services.filter((s) => selected.includes(s.id)).reduce((sum, s) => sum + s.duration_minutes, 0) || 60,
    [services, selected],
  );

  useEffect(() => {
    setDuration(autoDuration);
  }, [autoDuration]);

  async function save() {
    setBusy(true);
    setError("");
    setWarning("");
    try {
      const result = await api<{ id: string; square?: { warning?: string; status?: string } }>("/api/appointments", {
        method: "POST",
        body: JSON.stringify({ clientId, serviceIds: selected, date, time, durationMinutes: duration, notes }),
      });
      if (result.square?.warning) {
        setWarning(result.square.warning);
        setSavedId(result.id);
        setBusy(false);
        return;
      }
      window.location.href = `/appointments/${result.id}`;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not book");
      setBusy(false);
    }
  }

  return (
    <div className="stack">
      <h1 className="display" style={{ margin: 0, fontSize: 28 }}>
        Book
      </h1>
      {error ? <div className="banner banner-dry">{error}</div> : null}
      {warning ? (
        <div className="banner banner-dry">
          {warning}. The appointment is saved in the app and Calendar.
          {savedId ? (
            <>
              {" "}
              <a href={`/appointments/${savedId}`}>Open appointment</a>
            </>
          ) : null}
        </div>
      ) : null}
      <div className="card">
        <label className="field">
          <span>Client</span>
          <select value={clientId} onChange={(e) => setClientId(e.target.value)}>
            <option value="">Choose a client</option>
            {clients.map((client) => (
              <option key={client.id} value={client.id}>
                {client.name}
              </option>
            ))}
          </select>
        </label>
        <div className="field">
          <span>Services</span>
          <div className="row" style={{ flexWrap: "wrap" }}>
            {services.map((service) => {
              const on = selected.includes(service.id);
              return (
                <button
                  key={service.id}
                  type="button"
                  className={`chip ${on ? "on" : ""}`}
                  onClick={() =>
                    setSelected((cur) => (on ? cur.filter((id) => id !== service.id) : [...cur, service.id]))
                  }
                >
                  {service.name}
                </button>
              );
            })}
          </div>
        </div>
        <label className="field">
          <span>Date</span>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
        <label className="field">
          <span>Start time</span>
          <input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
        </label>
        <label className="field">
          <span>Duration (minutes)</span>
          <input type="number" value={duration} onChange={(e) => setDuration(Number(e.target.value))} />
        </label>
        <label className="field">
          <span>Notes</span>
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} />
        </label>
        <button className="btn" style={{ width: "100%" }} disabled={!clientId || busy || Boolean(savedId)} onClick={save}>
          {busy ? "Booking…" : savedId ? "Saved" : "Save appointment"}
        </button>
      </div>
      {date ? <DayBusy date={date} time={time} durationMinutes={duration} timezone={timezone} /> : null}
    </div>
  );
}
