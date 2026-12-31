"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { PullRefresh } from "@/components/PullRefresh";
import { api } from "@/lib/client";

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
    const data = await api<{ appointments: Appt[] }>(`/api/appointments?view=week&date=${start}`);
    setAppointments(data.appointments);
  }

  useEffect(() => {
    load().catch(() => undefined);
  }, []);

  const groups = new Map<string, Appt[]>();
  for (const appt of appointments) {
    const key = new Date(appt.start_at).toLocaleDateString("en-US", {
      timeZone: timezone,
      weekday: "long",
      month: "short",
      day: "numeric",
    });
    groups.set(key, [...(groups.get(key) ?? []), appt]);
  }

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
      {[...groups.entries()].map(([day, items]) => (
        <section key={day} className="stack">
          <h2 style={{ margin: 0, fontSize: 18 }}>{day}</h2>
          {items.map((appt) => (
            <Link key={appt.id} href={`/appointments/${appt.id}`} className="card" style={{ textDecoration: "none", color: "inherit" }}>
              <div className="spread">
                <strong>
                  {new Date(appt.start_at).toLocaleTimeString("en-US", {
                    timeZone: timezone,
                    hour: "numeric",
                    minute: "2-digit",
                  })}
                </strong>
                <span className="muted">{appt.status}</span>
              </div>
              <div style={{ fontWeight: 800 }}>{appt.client_name || "Unlinked calendar event"}</div>
              <div className="muted">{appt.services.map((s) => s.name).join(", ") || appt.title}</div>
            </Link>
          ))}
        </section>
      ))}
      {appointments.length === 0 ? <div className="card muted">No appointments this week.</div> : null}
    </div>
    </PullRefresh>
  );
}
