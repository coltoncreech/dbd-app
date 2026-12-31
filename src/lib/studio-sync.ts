import { calendarStatus, syncCalendar } from "./calendar";
import { sql } from "./db";
import { syncPersonalCalendars } from "./personal";
import { sendDueReminders } from "./sms";
import { squareStatus, syncSquareBookings } from "./square";

const POLL_MS = 2 * 60 * 1000;
const BACKGROUND_MS = 5 * 60 * 1000;

export type StudioSyncResult = {
  skipped: boolean;
  reminders: number;
  calendar: { mode: string; pulled: number; error?: string };
  square: { mode: string; imported: number; updated: number; error?: string };
  personal: { mode: string; pulled: number; needsConsent?: boolean; error?: string };
};

export async function runStudioSync(opts?: { force?: boolean; fullSquare?: boolean }): Promise<StudioSyncResult> {
  const force = Boolean(opts?.force);
  if (!force && (await recentlyPolled())) {
    return {
      skipped: true,
      reminders: 0,
      calendar: { mode: (await calendarStatus()).mode, pulled: 0 },
      square: { mode: (await squareStatus()).mode, imported: 0, updated: 0 },
      personal: { mode: (await calendarStatus()).mode, pulled: 0 },
    };
  }
  await markPolled();
  const reminders = await sendDueReminders();
  const calendar = await syncCalendar();
  const personal = await syncPersonalCalendars(force);
  const square = await syncSquareBookings({ full: Boolean(opts?.fullSquare) });
  return { skipped: false, reminders, calendar, personal, square };
}

export function startStudioPoller(): void {
  const cache = globalThis as unknown as { studioPoller?: ReturnType<typeof setInterval> };
  if (cache.studioPoller) return;
  if (process.env.NEXT_PHASE === "phase-production-build" || process.env.npm_lifecycle_event === "build") return;
  cache.studioPoller = setInterval(() => {
    void runStudioSync({ force: false }).catch(() => undefined);
  }, BACKGROUND_MS);
  cache.studioPoller.unref?.();
}

async function recentlyPolled(): Promise<boolean> {
  const rows = await sql<{ value: string }>("select value from settings where key = $1", ["last_poll_at"]);
  const last = rows[0]?.value ? Date.parse(rows[0].value) : 0;
  return Number.isFinite(last) && Date.now() - last < POLL_MS;
}

async function markPolled(): Promise<void> {
  await sql(
    `insert into settings (key, value) values ($1, $2)
     on conflict (key) do update set value = excluded.value`,
    ["last_poll_at", new Date().toISOString()],
  );
}
