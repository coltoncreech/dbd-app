export type PersonalBlock = {
  id: string;
  calendarId: string;
  calendarName: string;
  title: string;
  startAt: string;
  endAt: string;
  allDay: boolean;
};

export function personalLabel(event: PersonalBlock, showTitles: boolean): string {
  if (!showTitles) return "Busy";
  return event.title.trim() || "Busy";
}

export function overlapsPersonal(
  start: Date,
  end: Date,
  events: PersonalBlock[],
): PersonalBlock[] {
  return events.filter((event) => start < new Date(event.endAt) && end > new Date(event.startAt));
}

export function localDateKey(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone }).format(new Date(iso));
}
