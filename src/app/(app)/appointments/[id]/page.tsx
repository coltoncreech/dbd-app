"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { DayBusy } from "@/components/DayBusy";
import { api } from "@/lib/client";

type Appt = {
  id: string;
  client_id: string | null;
  client_name: string | null;
  title: string;
  start_at: string;
  duration_minutes: number;
  notes: string;
  status: string;
  confirmation_status: string;
  checked_out: boolean;
  square_sync_status: string;
  square_sync_error: string;
  square_booking_id: string | null;
  services: Array<{ name: string; price_cents: number }>;
};

type Client = { id: string; name: string };

export default function AppointmentPage() {
  const params = useParams<{ id: string }>();
  const [appt, setAppt] = useState<Appt | null>(null);
  const [clients, setClients] = useState<Client[]>([]);
  const [timezone, setTimezone] = useState("America/Denver");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [clientId, setClientId] = useState("");
  const [error, setError] = useState("");
  const [squareWarning, setSquareWarning] = useState("");

  async function load() {
    const [data, people, me] = await Promise.all([
      api<{ appointment: Appt }>(`/api/appointments/${params.id}`),
      api<{ clients: Client[] }>("/api/clients"),
      api<{ settings: { timezone: string } }>("/api/auth/me"),
    ]);
    setAppt(data.appointment);
    setClients(people.clients);
    setTimezone(me.settings.timezone);
    setClientId(data.appointment.client_id ?? "");
    const localDate = new Intl.DateTimeFormat("en-CA", { timeZone: me.settings.timezone }).format(
      new Date(data.appointment.start_at),
    );
    const localTime = new Intl.DateTimeFormat("en-GB", {
      timeZone: me.settings.timezone,
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).format(new Date(data.appointment.start_at));
    setDate(localDate);
    setTime(localTime);
  }

  useEffect(() => {
    const warning = new URLSearchParams(window.location.search).get("square");
    if (warning) setSquareWarning(warning);
    load().catch((err: Error) => setError(err.message));
  }, [params.id]);

  async function patch(body: Record<string, unknown>) {
    setError("");
    try {
      const result = await api<{ square?: { warning?: string } }>(`/api/appointments/${params.id}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      });
      setSquareWarning(result.square?.warning ?? "");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update");
    }
  }

  if (!appt) return <div className="card muted">{error || "Loading…"}</div>;

  return (
    <div className="stack">
      <h1 className="display" style={{ margin: 0, fontSize: 28 }}>
        {appt.client_name || "Unlinked event"}
      </h1>
      {error ? <div className="banner banner-dry">{error}</div> : null}
      {squareWarning || appt.square_sync_error ? (
        <div className="banner banner-dry">{squareWarning || appt.square_sync_error}</div>
      ) : null}
      {appt.square_booking_id ? <div className="banner banner-sample">In Square. Square sends the client texts.</div> : null}
      <div className="card stack">
        <div>
          {new Date(appt.start_at).toLocaleString("en-US", {
            timeZone: timezone,
            weekday: "short",
            month: "short",
            day: "numeric",
            hour: "numeric",
            minute: "2-digit",
          })}{" "}
          · {appt.duration_minutes} min
        </div>
        <div className="muted">{appt.services.map((s) => s.name).join(", ") || appt.title}</div>
        <div className="row" style={{ flexWrap: "wrap" }}>
          <span className="chip">{appt.status}</span>
          <span className="chip">{appt.confirmation_status === "confirmed" ? "Client confirmed" : "Awaiting confirm"}</span>
        </div>
        {appt.notes ? <p style={{ margin: 0 }}>{appt.notes}</p> : null}
      </div>
      {!appt.client_id ? (
        <div className="card">
          <label className="field">
            <span>Attach a client</span>
            <select value={clientId} onChange={(e) => setClientId(e.target.value)}>
              <option value="">Choose a client</option>
              {clients.map((client) => (
                <option key={client.id} value={client.id}>
                  {client.name}
                </option>
              ))}
            </select>
          </label>
          <button className="btn" disabled={!clientId} onClick={() => patch({ clientId })}>
            Attach client
          </button>
        </div>
      ) : null}
      <div className="card">
        <label className="field">
          <span>Date</span>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
        <label className="field">
          <span>Time</span>
          <input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
        </label>
        <button className="btn btn-secondary" style={{ width: "100%" }} onClick={() => patch({ date, time })}>
          Reschedule
        </button>
      </div>
      {date ? <DayBusy date={date} time={time} durationMinutes={appt.duration_minutes} timezone={timezone} /> : null}
      <div className="row">
        {!appt.checked_out && appt.status !== "cancelled" ? (
          <Link href={`/appointments/${appt.id}/checkout`} className="btn" style={{ flex: 1 }}>
            Checkout
          </Link>
        ) : null}
        {appt.status !== "cancelled" && appt.status !== "completed" ? (
          <button className="btn btn-ghost" style={{ flex: 1 }} onClick={() => patch({ status: "cancelled" })}>
            Cancel
          </button>
        ) : null}
      </div>
    </div>
  );
}
