"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/client";

type Settings = {
  timezone: string;
  reminderHours: number;
  cancelFeeCents: number;
  allowedEmails: string;
  templateConfirmation: string;
  templateReschedule: string;
  templateCancel: string;
  templateReminder: string;
  twilioBackupEnabled: boolean;
};

type SquareStatus = {
  mode: string;
  configured: boolean;
  connected: boolean;
  environment: string;
  teamMemberName: string | null;
  supportSellerLevelWrites: boolean | null;
  allowUserCancel: boolean | null;
  lastSyncError: string | null;
};

type Catalog = { variation_id: string; name: string };
type ServiceMap = { id: string; name: string; square_variation_id: string | null };

export default function SettingsPage() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [meta, setMeta] = useState<{
    googleConfigured: boolean;
    twilioConfigured: boolean;
    calendar: { mode: string; email: string | null; calendarName: string | null; calendarId: string | null; lastSyncError: string | null };
    square: SquareStatus;
  } | null>(null);
  const [catalog, setCatalog] = useState<Catalog[]>([]);
  const [services, setServices] = useState<ServiceMap[]>([]);
  const [saved, setSaved] = useState("");
  const [squareNote, setSquareNote] = useState("");
  const [calendars, setCalendars] = useState<Array<{ id: string; name: string }>>([]);
  const [personal, setPersonal] = useState<{
    mode: string;
    needsConsent: boolean;
    showTitles: boolean;
    calendars: Array<{ id: string; name: string; primary: boolean; selected: boolean }>;
  } | null>(null);

  async function load() {
    const data = await api<{
      settings: Settings;
      googleConfigured: boolean;
      twilioConfigured: boolean;
      calendar: { mode: string; email: string | null; calendarName: string | null; calendarId: string | null; lastSyncError: string | null };
      square: SquareStatus;
    }>("/api/settings");
    setSettings(data.settings);
    setMeta(data);
    const mapped = await api<{ catalog: Catalog[]; services: ServiceMap[] }>("/api/square/services");
    setCatalog(mapped.catalog);
    setServices(mapped.services);
    const studio = await api<{ calendars: Array<{ id: string; name: string }> }>("/api/calendar").catch(() => ({ calendars: [] }));
    setCalendars(studio.calendars);
    const life = await api<{
      mode: string;
      needsConsent: boolean;
      showTitles: boolean;
      calendars: Array<{ id: string; name: string; primary: boolean; selected: boolean }>;
    }>("/api/personal/settings").catch(() => null);
    setPersonal(life);
  }

  async function savePersonal(next: {
    showTitles: boolean;
    calendars: Array<{ id: string; name: string; primary: boolean; selected: boolean }>;
  }) {
    const saved = await api<{
      mode: string;
      needsConsent: boolean;
      showTitles: boolean;
      calendars: Array<{ id: string; name: string; primary: boolean; selected: boolean }>;
    }>("/api/personal/settings", {
      method: "PATCH",
      body: JSON.stringify({
        showTitles: next.showTitles,
        selectedIds: next.calendars.filter((calendar) => calendar.selected).map((calendar) => calendar.id),
      }),
    });
    setPersonal(saved);
  }

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("square") === "connected") setSquareNote("Square is connected.");
    if (params.get("square") === "dry-run") setSquareNote("Square is in dry-run until the application secrets are added.");
    if (params.get("square") === "error" || params.get("square") === "token") setSquareNote("Square sign-in did not finish.");
    load().catch(() => undefined);
  }, []);

  if (!settings || !meta) return <div className="card muted">Loading…</div>;

  async function save() {
    await api("/api/settings", { method: "PATCH", body: JSON.stringify(settings) });
    setSaved("Saved");
  }

  return (
    <div className="stack">
      <h1 className="display" style={{ margin: 0, fontSize: 28 }}>
        Settings
      </h1>
      {squareNote ? <div className="banner banner-sample">{squareNote}</div> : null}
      <div className="card stack">
        <div>Google: {meta.googleConfigured ? "configured" : "not configured"}</div>
        <div>Calendar: {meta.calendar.mode === "live" ? `live · ${meta.calendar.calendarName || "Done by Darcee"}` : "dry-run"}</div>
        <div>Square texts: {meta.square.mode === "live" ? "live" : "dry-run"}</div>
        <div>Twilio backup: {settings.twilioBackupEnabled ? (meta.twilioConfigured ? "on" : "on, dry-run") : "off"}</div>
        <p className="muted" style={{ margin: 0, fontSize: 13 }}>
          On iPhone, open this page in Safari, tap Share, then Add to Home Screen.
        </p>
      </div>

      <div className="card stack">
        <strong>Studio calendar</strong>
        <p className="muted" style={{ margin: 0, fontSize: 14 }}>
          Nail appointments stay on a separate Google calendar named Done by Darcee, in rose, so it can be turned on or off without mixing with personal events. The app writes only to that studio calendar.
        </p>
        {meta.googleConfigured ? (
          <a className="btn" href="/api/auth/google">
            Connect Google Calendar
          </a>
        ) : (
          <p className="muted" style={{ margin: 0, fontSize: 13 }}>
            Add the Google secrets, then connect Calendar here.
          </p>
        )}
        {meta.calendar.lastSyncError ? <div className="banner banner-dry">{meta.calendar.lastSyncError}</div> : null}
        {meta.calendar.mode === "live" ? (
          <>
            <div>Using: {meta.calendar.calendarName || "Done by Darcee"}</div>
            {calendars.length > 1 ? (
              <label className="field">
                <span>Calendar created by this app</span>
                <select
                  value={meta.calendar.calendarId ?? ""}
                  onChange={async (e) => {
                    await api("/api/calendar", { method: "POST", body: JSON.stringify({ calendarId: e.target.value }) });
                    await load();
                  }}
                >
                  {calendars.map((calendar) => (
                    <option key={calendar.id} value={calendar.id}>
                      {calendar.name}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            <button
              className="btn btn-secondary"
              onClick={async () => {
                await api("/api/calendar", { method: "POST", body: JSON.stringify({ create: true }) });
                await load();
              }}
            >
              Use the Done by Darcee calendar
            </button>
          </>
        ) : null}
      </div>

      <div className="card stack">
        <strong>Life calendars</strong>
        <p className="muted" style={{ margin: 0, fontSize: 14 }}>
          Choose which other Google calendars count as busy. The app only reads them. Personal events show in gray on the day, week, and booking screens. The primary calendar is on by default.
        </p>
        {personal?.needsConsent ? (
          <a className="btn" href="/api/auth/google">
            Allow personal calendars
          </a>
        ) : null}
        {personal?.mode === "dry-run" ? (
          <p className="muted" style={{ margin: 0, fontSize: 13 }}>
            Sample life events are showing until Google is connected.
          </p>
        ) : null}
        {personal?.calendars.map((calendar) => (
          <label key={calendar.id} className="row" style={{ minHeight: 48 }}>
            <input
              type="checkbox"
              checked={calendar.selected}
              onChange={(e) => {
                if (!personal) return;
                const calendars = personal.calendars.map((item) =>
                  item.id === calendar.id ? { ...item, selected: e.target.checked } : item,
                );
                void savePersonal({ showTitles: personal.showTitles, calendars });
              }}
            />
            <span>
              {calendar.name}
              {calendar.primary ? " · primary" : ""}
            </span>
          </label>
        ))}
        {personal ? (
          <label className="row" style={{ minHeight: 48 }}>
            <input
              type="checkbox"
              checked={!personal.showTitles}
              onChange={(e) => {
                void savePersonal({ showTitles: !e.target.checked, calendars: personal.calendars });
              }}
            />
            <span>Show only Busy instead of event titles</span>
          </label>
        ) : null}
      </div>

      <div className="card stack">
        <strong>Square Appointments</strong>
        <p className="muted" style={{ margin: 0, fontSize: 14 }}>
          Square sends the client texts from the number they already have saved. The free plan uses buyer-level booking writes.
        </p>
        {meta.square.mode !== "live" ? (
          <div className="banner banner-dry">
            Square dry-run: bookings stay in the app and Calendar, and Square does not text, until Square is connected.
          </div>
        ) : null}
        <div>Environment: {meta.square.environment}</div>
        <div>
          Seller-level writes:{" "}
          {meta.square.supportSellerLevelWrites == null
            ? "unknown until Square is connected"
            : meta.square.supportSellerLevelWrites
              ? "supported"
              : "not supported on this plan"}
        </div>
        <div>Bookable staff: {meta.square.teamMemberName || "not loaded"}</div>
        <div>
          Clients can cancel in Square:{" "}
          {meta.square.allowUserCancel == null ? "unknown" : meta.square.allowUserCancel ? "yes" : "no"}
        </div>
        {meta.square.lastSyncError ? <div className="banner banner-dry">{meta.square.lastSyncError}</div> : null}
        {meta.square.configured ? (
          <a className="btn" href="/api/square/connect">
            Connect Square
          </a>
        ) : (
          <>
            <button className="btn" disabled>
              Connect Square
            </button>
            <p className="muted" style={{ margin: 0, fontSize: 13 }}>
              Add the Square application secrets, then use Connect Square. The free plan request leaves out seller-level write access.
            </p>
          </>
        )}
        <button
          className="btn btn-secondary"
          onClick={async () => {
            const result = await api<{
              square: { imported: number; updated: number; error?: string; mode: string };
            }>("/api/sync", { method: "POST", body: JSON.stringify({ force: true, fullSquare: true }) });
            setSquareNote(
              result.square.mode === "dry-run"
                ? "Square dry-run: nothing was imported."
                : result.square.error ||
                    `Square sync: ${result.square.imported} imported, ${result.square.updated} updated.`,
            );
            await load();
          }}
        >
          Import Square bookings
        </button>
      </div>

      <div className="card stack">
        <strong>Map services to Square</strong>
        <p className="muted" style={{ margin: 0, fontSize: 14 }}>
          Square needs a catalog service on each booking. Matching names are mapped automatically after import.
        </p>
        {services.map((service) => (
          <label key={service.id} className="field">
            <span>{service.name}</span>
            <select
              value={service.square_variation_id ?? ""}
              onChange={async (e) => {
                await api("/api/square/services", {
                  method: "PATCH",
                  body: JSON.stringify({ serviceId: service.id, variationId: e.target.value || null }),
                });
                await load();
              }}
            >
              <option value="">Not mapped</option>
              {catalog.map((item) => (
                <option key={item.variation_id} value={item.variation_id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>

      <div className="card">
        <label className="row" style={{ minHeight: 48 }}>
          <input
            type="checkbox"
            checked={settings.twilioBackupEnabled}
            onChange={(e) => setSettings({ ...settings, twilioBackupEnabled: e.target.checked })}
          />
          Use Twilio as a backup when Square cannot text
        </label>
        <p className="muted" style={{ marginTop: 0, fontSize: 13 }}>
          Off by default. Square stays the primary texting route. Twilio reply texts need the app to be public, so leave this off while the app is private.
        </p>
        <label className="field">
          <span>Timezone</span>
          <input value={settings.timezone} onChange={(e) => setSettings({ ...settings, timezone: e.target.value })} />
        </label>
        <label className="field">
          <span>Reminder hours before</span>
          <input
            type="number"
            value={settings.reminderHours}
            onChange={(e) => setSettings({ ...settings, reminderHours: Number(e.target.value) })}
          />
        </label>
        <label className="field">
          <span>Default cancel / no-show fee</span>
          <input
            value={(settings.cancelFeeCents / 100).toFixed(2)}
            onChange={(e) => setSettings({ ...settings, cancelFeeCents: Math.round(Number(e.target.value) * 100) })}
          />
        </label>
        <label className="field">
          <span>Extra allowed emails</span>
          <input
            value={settings.allowedEmails}
            onChange={(e) => setSettings({ ...settings, allowedEmails: e.target.value })}
            placeholder="darcee@example.com, colton@example.com"
          />
        </label>
        <label className="field">
          <span>Confirmation template</span>
          <textarea value={settings.templateConfirmation} onChange={(e) => setSettings({ ...settings, templateConfirmation: e.target.value })} />
        </label>
        <label className="field">
          <span>Reschedule template</span>
          <textarea value={settings.templateReschedule} onChange={(e) => setSettings({ ...settings, templateReschedule: e.target.value })} />
        </label>
        <label className="field">
          <span>Cancel template</span>
          <textarea value={settings.templateCancel} onChange={(e) => setSettings({ ...settings, templateCancel: e.target.value })} />
        </label>
        <label className="field">
          <span>Reminder template</span>
          <textarea value={settings.templateReminder} onChange={(e) => setSettings({ ...settings, templateReminder: e.target.value })} />
        </label>
        <button className="btn" style={{ width: "100%" }} onClick={save}>
          Save settings
        </button>
        {saved ? <div className="muted">{saved}</div> : null}
      </div>
    </div>
  );
}
