"use client";

import { useEffect, useState } from "react";
import { PersonalEventCard } from "@/components/PersonalBlocks";
import { api } from "@/lib/client";
import { overlapsPersonal, personalLabel, type PersonalBlock } from "@/lib/personal-overlap";

type Appt = { id: string; client_name: string | null; title: string; start_at: string; duration_minutes: number };

export function DayBusy({
  date,
  time,
  durationMinutes,
  timezone,
}: {
  date: string;
  time: string;
  durationMinutes: number;
  timezone: string;
}) {
  const [events, setEvents] = useState<PersonalBlock[]>([]);
  const [appointments, setAppointments] = useState<Appt[]>([]);
  const [showTitles, setShowTitles] = useState(true);
  const [needsConsent, setNeedsConsent] = useState(false);

  useEffect(() => {
    if (!date) return;
    Promise.all([
      api<{ events: PersonalBlock[]; showTitles: boolean; needsConsent: boolean }>(`/api/personal?view=day&date=${date}`),
      api<{ appointments: Appt[] }>(`/api/appointments?view=day&date=${date}`),
    ])
      .then(([personal, day]) => {
        setEvents(personal.events);
        setShowTitles(personal.showTitles);
        setNeedsConsent(personal.needsConsent);
        setAppointments(day.appointments);
      })
      .catch(() => undefined);
  }, [date]);

  const start = date && time ? zonedGuess(date, time, timezone) : null;
  const end = start ? new Date(start.getTime() + durationMinutes * 60000) : null;
  const hits = start && end ? overlapsPersonal(start, end, events) : [];

  return (
    <div className="stack">
      {needsConsent ? (
        <div className="banner banner-dry">
          Allow personal calendars so this screen can show life events around the appointment.{" "}
          <a href="/api/auth/google">Allow personal calendars</a>
        </div>
      ) : null}
      {hits.length > 0 ? (
        <div className="banner banner-dry">
          This time overlaps {hits.map((event) => personalLabel(event, showTitles)).join(", ")}. You can still save this time.
        </div>
      ) : null}
      {events.filter((event) => event.allDay).map((event) => (
        <PersonalEventCard key={event.id} event={event} timezone={timezone} showTitles={showTitles} />
      ))}
      {[
        ...appointments.map((appt) => ({ kind: "appt" as const, startAt: appt.start_at, appt })),
        ...events.filter((event) => !event.allDay).map((event) => ({ kind: "personal" as const, startAt: event.startAt, event })),
      ]
        .sort((a, b) => a.startAt.localeCompare(b.startAt))
        .map((item) =>
          item.kind === "appt" ? (
            <div key={item.appt.id} className="card">
              <div className="spread">
                <strong>
                  {new Date(item.appt.start_at).toLocaleTimeString("en-US", {
                    timeZone: timezone,
                    hour: "numeric",
                    minute: "2-digit",
                  })}
                </strong>
                <span className="muted">{item.appt.duration_minutes} min</span>
              </div>
              <div style={{ fontWeight: 800 }}>{item.appt.client_name || item.appt.title}</div>
            </div>
          ) : (
            <PersonalEventCard key={item.event.id} event={item.event} timezone={timezone} showTitles={showTitles} />
          ),
        )}
    </div>
  );
}

function zonedGuess(date: string, time: string, timeZone: string): Date {
  const [year, month, day] = date.split("-").map(Number);
  const [hour, minute] = time.split(":").map(Number);
  const utcGuess = Date.UTC(year, month - 1, day, hour, minute, 0);
  const offset = tzOffsetMs(new Date(utcGuess), timeZone);
  let instant = utcGuess - offset;
  const offset2 = tzOffsetMs(new Date(instant), timeZone);
  if (offset2 !== offset) instant = utcGuess - offset2;
  return new Date(instant);
}

function tzOffsetMs(date: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const bag: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== "literal") bag[part.type] = part.value;
  }
  const asUtc = Date.UTC(
    Number(bag.year),
    Number(bag.month) - 1,
    Number(bag.day),
    Number(bag.hour),
    Number(bag.minute),
    Number(bag.second),
  );
  return asUtc - date.getTime();
}
