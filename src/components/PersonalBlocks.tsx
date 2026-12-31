"use client";

import { personalLabel, type PersonalBlock } from "@/lib/personal-overlap";

export function PersonalEventCard({
  event,
  timezone,
  showTitles,
}: {
  event: PersonalBlock;
  timezone: string;
  showTitles: boolean;
}) {
  const start = new Date(event.startAt);
  const end = new Date(event.endAt);
  const time = event.allDay
    ? "All day"
    : `${start.toLocaleTimeString("en-US", { timeZone: timezone, hour: "numeric", minute: "2-digit" })} – ${end.toLocaleTimeString("en-US", { timeZone: timezone, hour: "numeric", minute: "2-digit" })}`;
  return (
    <div className="personal-block">
      <div className="spread">
        <strong>{time}</strong>
        <span>Personal</span>
      </div>
      <div style={{ fontWeight: 800, marginTop: 4 }}>{personalLabel(event, showTitles)}</div>
      <div className="muted">{event.calendarName}</div>
    </div>
  );
}

export function sortAgenda<T extends { startAt: string; allDay?: boolean }>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    if (Boolean(a.allDay) !== Boolean(b.allDay)) return a.allDay ? -1 : 1;
    return a.startAt.localeCompare(b.startAt);
  });
}
