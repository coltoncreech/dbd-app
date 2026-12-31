"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { PersonalEventCard } from "@/components/PersonalBlocks";
import { PullRefresh } from "@/components/PullRefresh";
import { api } from "@/lib/client";
import { localDateKey, type PersonalBlock } from "@/lib/personal-overlap";

type Appt = {
  id: string;
  client_name: string | null;
  title: string;
  start_at: string;
  duration_minutes: number;
  status: string;
  confirmation_status: string;
  checked_out: boolean;
  services: Array<{ name: string }>;
  square_sync_error: string;
  square_booking_id: string | null;
};

export default function TodayPage() {
  const [date, setDate] = useState("");
  const [timezone, setTimezone] = useState("America/Denver");
  const [appointments, setAppointments] = useState<Appt[]>([]);
  const [personal, setPersonal] = useState<PersonalBlock[]>([]);
  const [showTitles, setShowTitles] = useState(true);
  const [error, setError] = useState("");

  async function load(nextDate?: string) {
    const me = await api<{ settings: { timezone: string } }>("/api/auth/me");
    setTimezone(me.settings.timezone);
    const day =
      nextDate ||
      new Intl.DateTimeFormat("en-CA", { timeZone: me.settings.timezone }).format(new Date());
    setDate(day);
    const [data, busy] = await Promise.all([
      api<{ appointments: Appt[] }>(`/api/appointments?view=day&date=${day}`),
      api<{ events: PersonalBlock[]; showTitles: boolean }>(`/api/personal?view=day&date=${day}`),
    ]);
    setAppointments(data.appointments);
    setPersonal(busy.events.filter((event) => event.allDay || localDateKey(event.startAt, me.settings.timezone) === day));
    setShowTitles(busy.showTitles);
  }

  useEffect(() => {
    load().catch((err: Error) => setError(err.message));
  }, []);

  function shift(days: number) {
    const [y, m, d] = date.split("-").map(Number);
    const next = new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
    load(next).catch((err: Error) => setError(err.message));
  }

  const timed = [
    ...appointments.map((appt) => ({ kind: "appt" as const, startAt: appt.start_at, appt })),
    ...personal
      .filter((event) => !event.allDay)
      .map((event) => ({ kind: "personal" as const, startAt: event.startAt, event })),
  ].sort((a, b) => a.startAt.localeCompare(b.startAt));

  return (
    <PullRefresh
      onRefresh={async () => {
        await api("/api/sync", { method: "POST", body: JSON.stringify({ force: true }) });
        await load(date || undefined);
      }}
    >
      <div className="stack">
        <div className="spread">
          <button className="btn btn-ghost" onClick={() => shift(-1)}>
            Prev
          </button>
          <div style={{ textAlign: "center" }}>
            <div className="display" style={{ fontSize: 24 }}>
              {date
                ? new Date(`${date}T12:00:00`).toLocaleDateString("en-US", {
                    weekday: "long",
                    month: "long",
                    day: "numeric",
                  })
                : "Today"}
            </div>
            <div className="muted" style={{ fontSize: 13 }}>
              Day agenda
            </div>
          </div>
          <button className="btn btn-ghost" onClick={() => shift(1)}>
            Next
          </button>
        </div>
        {error ? <div className="banner banner-dry">{error}</div> : null}
        {personal
          .filter((event) => event.allDay)
          .map((event) => (
            <PersonalEventCard key={event.id} event={event} timezone={timezone} showTitles={showTitles} />
          ))}
        {appointments.length === 0 && personal.length === 0 ? (
          <div className="card muted">No appointments on this day.</div>
        ) : (
          timed.map((item) =>
            item.kind === "personal" ? (
              <PersonalEventCard key={item.event.id} event={item.event} timezone={timezone} showTitles={showTitles} />
            ) : (
              <AppointmentCard key={item.appt.id} appt={item.appt} timezone={timezone} />
            ),
          )
        )}
        <Link href="/book" className="btn">
          Book appointment
        </Link>
      </div>
    </PullRefresh>
  );
}

function AppointmentCard({ appt, timezone }: { appt: Appt; timezone: string }) {
  return (
    <Link href={`/appointments/${appt.id}`} className="card" style={{ textDecoration: "none", color: "inherit" }}>
      <div className="spread">
        <strong>
          {new Date(appt.start_at).toLocaleTimeString("en-US", {
            timeZone: timezone,
            hour: "numeric",
            minute: "2-digit",
          })}
        </strong>
        <span className="muted">{appt.duration_minutes} min</span>
      </div>
      <div style={{ fontSize: 18, fontWeight: 800, marginTop: 4 }}>
        {appt.client_name || "Unlinked calendar event"}
      </div>
      <div className="muted">{appt.services.map((s) => s.name).join(", ") || appt.title}</div>
      <div className="row" style={{ marginTop: 8, flexWrap: "wrap" }}>
        <span className="chip">{appt.status}</span>
        {appt.confirmation_status === "confirmed" ? <span className="chip on">Confirmed</span> : null}
        {appt.checked_out ? <span className="chip">Checked out</span> : null}
        {!appt.client_name ? <span className="chip">Needs client</span> : null}
        {appt.square_booking_id ? <span className="chip">In Square</span> : null}
        {appt.square_sync_error && !appt.square_booking_id ? (
          <span className="chip">Not in Square — no texts</span>
        ) : null}
      </div>
    </Link>
  );
}
