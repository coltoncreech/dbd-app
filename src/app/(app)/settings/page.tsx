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
};

export default function SettingsPage() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [meta, setMeta] = useState<{ googleConfigured: boolean; twilioConfigured: boolean; calendar: { mode: string; email: string | null } } | null>(null);
  const [saved, setSaved] = useState("");

  useEffect(() => {
    api<{ settings: Settings; googleConfigured: boolean; twilioConfigured: boolean; calendar: { mode: string; email: string | null } }>(
      "/api/settings",
    ).then((data) => {
      setSettings(data.settings);
      setMeta(data);
    });
  }, []);

  if (!settings) return <div className="card muted">Loading…</div>;

  async function save() {
    await api("/api/settings", { method: "PATCH", body: JSON.stringify(settings) });
    setSaved("Saved");
  }

  return (
    <div className="stack">
      <h1 className="display" style={{ margin: 0, fontSize: 28 }}>
        Settings
      </h1>
      <div className="card stack">
        <div>Google: {meta?.googleConfigured ? "configured" : "not configured"}</div>
        <div>Calendar: {meta?.calendar.mode === "live" ? `live · ${meta.calendar.email}` : "dry-run"}</div>
        <div>Twilio: {meta?.twilioConfigured ? "live" : "dry-run"}</div>
        <p className="muted" style={{ margin: 0, fontSize: 13 }}>
          On iPhone, open this page in Safari, tap Share, then Add to Home Screen.
        </p>
      </div>
      <div className="card">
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
