import { sql } from "./db";
import { googleClientId, googleClientSecret, plainSecret } from "./google";
import { DEFAULT_TZ } from "./tz";

export type AppSettings = {
  timezone: string;
  reminderHours: number;
  cancelFeeCents: number;
  businessName: string;
  allowedEmails: string;
  templateConfirmation: string;
  templateReschedule: string;
  templateCancel: string;
  templateReminder: string;
  twilioBackupEnabled: boolean;
};

const DEFAULTS: AppSettings = {
  timezone: DEFAULT_TZ,
  reminderHours: 24,
  cancelFeeCents: 1000,
  businessName: "Done by Darcee",
  allowedEmails: "",
  templateConfirmation:
    "Hi {first_name}, you're booked with Done by Darcee for {services} on {date} at {time}. Reply C to confirm. Reply STOP to opt out.",
  templateReschedule:
    "Hi {first_name}, your Done by Darcee appointment moved to {date} at {time} for {services}. Reply C to confirm.",
  templateCancel:
    "Hi {first_name}, your Done by Darcee appointment on {date} at {time} was cancelled. Text us if you want to rebook.",
  templateReminder:
    "Hi {first_name}, reminder from Done by Darcee: {services} on {date} at {time}. Reply C to confirm. Reply STOP to opt out.",
  twilioBackupEnabled: false,
};

export async function getSettings(): Promise<AppSettings> {
  const rows = await sql<{ key: string; value: string }>("select key, value from settings");
  const map = new Map(rows.map((r) => [r.key, r.value]));
  return {
    timezone: map.get("timezone") || DEFAULTS.timezone,
    reminderHours: Number(map.get("reminder_hours") || DEFAULTS.reminderHours) || 24,
    cancelFeeCents: Number(map.get("cancel_fee_cents") || DEFAULTS.cancelFeeCents) || 1000,
    businessName: map.get("business_name") || DEFAULTS.businessName,
    allowedEmails: map.get("allowed_emails") || "",
    templateConfirmation: map.get("template_confirmation") || DEFAULTS.templateConfirmation,
    templateReschedule: map.get("template_reschedule") || DEFAULTS.templateReschedule,
    templateCancel: map.get("template_cancel") || DEFAULTS.templateCancel,
    templateReminder: map.get("template_reminder") || DEFAULTS.templateReminder,
    twilioBackupEnabled: map.get("twilio_backup_enabled") === "true",
  };
}

export async function saveSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
  const entries: Array<[string, string]> = [];
  if (patch.timezone) entries.push(["timezone", patch.timezone]);
  if (patch.reminderHours != null) entries.push(["reminder_hours", String(patch.reminderHours)]);
  if (patch.cancelFeeCents != null) entries.push(["cancel_fee_cents", String(patch.cancelFeeCents)]);
  if (patch.businessName) entries.push(["business_name", patch.businessName]);
  if (patch.allowedEmails != null) entries.push(["allowed_emails", patch.allowedEmails]);
  if (patch.templateConfirmation) entries.push(["template_confirmation", patch.templateConfirmation]);
  if (patch.templateReschedule) entries.push(["template_reschedule", patch.templateReschedule]);
  if (patch.templateCancel) entries.push(["template_cancel", patch.templateCancel]);
  if (patch.templateReminder) entries.push(["template_reminder", patch.templateReminder]);
  if (patch.twilioBackupEnabled != null) {
    entries.push(["twilio_backup_enabled", patch.twilioBackupEnabled ? "true" : "false"]);
  }
  for (const [key, value] of entries) {
    await sql(
      `insert into settings (key, value) values ($1, $2)
       on conflict (key) do update set value = excluded.value`,
      [key, value],
    );
  }
  return getSettings();
}

export function envAllowedEmails(): string[] {
  return plainSecret(process.env.ALLOWED_EMAILS)
    .split(/[,;\s]+/)
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

export async function allowedEmailSet(): Promise<Set<string>> {
  const settings = await getSettings();
  const extra = settings.allowedEmails
    .split(/[,;\s]+/)
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return new Set([...envAllowedEmails(), ...extra]);
}

export function googleConfigured(): boolean {
  return Boolean(googleClientId() && googleClientSecret());
}

export function twilioConfigured(): boolean {
  return Boolean(
    process.env.TWILIO_ACCOUNT_SID?.trim() &&
      process.env.TWILIO_AUTH_TOKEN?.trim() &&
      process.env.TWILIO_FROM_NUMBER?.trim(),
  );
}
