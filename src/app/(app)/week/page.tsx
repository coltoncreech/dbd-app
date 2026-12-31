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
  status: string;
  services: Array<{ name: string }>;
};

export default function WeekPage() {
  const [timezone, setTimezone] = useState("America/Denver");
  const [appointments, setAppointments] = useState<Appt[]>([]);
  const [personal, setPersonal] = useState<PersonalBlock[]>([]);
  const [showTitles, setShowTitles] = useState(true);
  const [weekStart, setWeekStart] = useState("");

  async function load() {
    const me = await api<{ settings: { timezone: string } }>("/api/auth/me");
    setTimezone(me.settings.timezone);
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: me.settings.timezone }).format(new Date());
    const [y, m, d] = today.split("-").map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    const dow = dt.getUTCDay();
    const monday = new Date(dt);
    monday.setUTCDate(dt.getUTCDate() + (dow === 0 ? -6 : 1 - dow));
    const start = monday.toISOString().slice(0, 10);
    setWeekStart(start);
    const [data, busy] = await Promise.all([
      api<{ appointments: Appt[] }>(`/api/appointments?view=week&date=${start}`),
      api<{ events: PersonalBlock[]; showTitles: boolean }>(`/api/personal?view=week&date=${start}`),
    ]);
    setAppointments(data.appointments);
    setPersonal(busy.events);
    setShowTitles(busy.showTitles);
  }

  useEffect(() => {
    load().catch(() => undefined);
  }, []);

  const days = weekStart
    ? Array.from({ length: 7 }, (_, index) => {
        const [y, m, d] = weekStart.split("-").map(Number);
        return new Date(Date.UTC(y, m - 1, d + index)).toISOString().slice(0, 10);
      })
    : [];

  return (
    <PullRefresh
      onRefresh={async () => {
        await api("/api/sync", { method: "POST", body: JSON.stringify({ force: true }) });
        await load();
      }}
    >
      <div className="stack">
        <h1 className="display" style={{ margin: 0, fontSize: 28 }}>
          This week
        </h1>
        {days.map((day) => {
          const dayAppointments = appointments.filter((appt) => localDateKey(appt.start_at, timezone) === day);
          const dayPersonal = personal.filter(
            (event) => event.allDay ? localDateKey(event.startAt, timezone) <= day && localDateKey(new Date(new Date(event.endAt).getTime() - 1).toISOString(), timezone) >= day : localDateKey(event.startAt, timezone) === day,
          );
          if (dayAppointments.length === 0 && dayPersonal.length === 0) return null;
          const label = new Date(`${day}T12:00:00`).toLocaleDateString("en-US", {
            weekday: "long",
            month: "short",
            day: "numeric",
          });
          const timed = [
            ...dayAppointments.map((appt) => ({ kind: "appt" as const, startAt: appt.start_at, appt })),
            ...dayPersonal
              .filter((event) => !event.allDay)
              .map((event) => ({ kind: "personal" as const, startAt: event.startAt, event })),
          ].sort((a, b) => a.startAt.localeCompare(b.startAt));
          return (
            <section key={day} className="stack">
              <h2 style={{ margin: 0, fontSize: 18 }}>{label}</h2>
              {dayPersonal
                .filter((event) => event.allDay)
                .map((event) => (
                  <PersonalEventCard key={event.id} event={event} timezone={timezone} showTitles={showTitles} />
                ))}
              {timed.map((item) =>
                item.kind === "personal" ? (
                  <PersonalEventCard key={item.event.id} event={item.event} timezone={timezone} showTitles={showTitles} />
                ) : (
                  <Link
                    key={item.appt.id}
                    href={`/appointments/${item.appt.id}`}
                    className="card"
                    style={{ textDecoration: "none", color: "inherit" }}
                  >
                    <div className="spread">
                      <strong>
                        {new Date(item.appt.start_at).toLocaleTimeString("en-US", {
                          timeZone: timezone,
                          hour: "numeric",
                          minute: "2-digit",
                        })}
                      </strong>
                      <span className="muted">{item.appt.status}</span>
                    </div>
                    <div style={{ fontWeight: 800 }}>{item.appt.client_name || "Unlinked calendar event"}</div>
                    <div className="muted">{item.appt.services.map((s) => s.name).join(", ") || item.appt.title}</div>
                  </Link>
                ),
              )}
            </section>
          );
        })}
        {appointments.length === 0 && personal.length === 0 ? (
          <div className="card muted">No appointments this week.</div>
        ) : null}
      </div>
    </PullRefresh>
  );
}
