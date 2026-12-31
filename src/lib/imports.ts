import { sql } from "./db";
import { parseCsv, pick, rowsToObjects } from "./csv";
import { newId } from "./ids";
import { dollarsToCents } from "./money";
import { firstName, normalizePhone } from "./phone";
import { getSettings } from "./settings";
import { zonedLocalToUtc } from "./tz";

export async function importSquareClients(csv: string): Promise<string> {
  const rows = rowsToObjects(parseCsv(csv));
  let created = 0;
  let merged = 0;
  for (const row of rows) {
    const first = pick(row, ["firstname", "first"]);
    const last = pick(row, ["lastname", "last"]);
    const name =
      pick(row, ["name", "customername"]) ||
      [first, last].filter(Boolean).join(" ") ||
      pick(row, ["nickname"]);
    if (!name) continue;
    const phone = normalizePhone(
      pick(row, ["phonenumber", "phone", "mobile", "mobilephone"]),
    );
    const email = pick(row, ["emailaddress", "email"]);
    const notes = pick(row, ["memo", "notes", "note"]);
    if (phone) {
      const existing = await sql<{ id: string; email: string; notes: string }>(
        "select id, email, notes from clients where phone = $1",
        [phone],
      );
      if (existing[0]) {
        await sql(
          `update clients set
             name = $1,
             email = case when email = '' then $2 else email end,
             notes = case when notes = '' then $3 else notes end,
             updated_at = now()
           where id = $4`,
          [name, email, notes, existing[0].id],
        );
        merged += 1;
        continue;
      }
    }
    await sql(
      `insert into clients (id, name, phone, email, notes) values ($1,$2,$3,$4,$5)`,
      [newId(), name, phone, email, notes],
    );
    created += 1;
  }
  const summary = `Square clients: ${created} added, ${merged} merged by phone.`;
  await recordImport("square_clients", summary);
  return summary;
}

export async function importSquareServices(csv: string): Promise<string> {
  const rows = rowsToObjects(parseCsv(csv));
  let created = 0;
  let updated = 0;
  for (const row of rows) {
    const name = pick(row, ["itemname", "name", "servicename", "service"]);
    if (!name) continue;
    const price = dollarsToCents(pick(row, ["price", "defaultprice", "amount"]) || "0");
    const durationRaw = pick(row, ["duration", "durationminutes", "minutes"]);
    const duration = Number(durationRaw.replace(/[^0-9]/g, "")) || 60;
    const existing = await sql<{ id: string }>(
      "select id from services where lower(name) = lower($1)",
      [name],
    );
    if (existing[0]) {
      await sql(
        "update services set default_price_cents = $1, duration_minutes = $2 where id = $3",
        [price, duration, existing[0].id],
      );
      updated += 1;
    } else {
      await sql(
        "insert into services (id, name, default_price_cents, duration_minutes) values ($1,$2,$3,$4)",
        [newId(), name, price, duration],
      );
      created += 1;
    }
  }
  const summary = `Square services: ${created} added, ${updated} updated.`;
  await recordImport("square_services", summary);
  return summary;
}

export async function importSquareAppointments(csv: string): Promise<string> {
  const settings = await getSettings();
  const rows = rowsToObjects(parseCsv(csv));
  let created = 0;
  let skipped = 0;
  for (const row of rows) {
    const customer = pick(row, ["customername", "clientname", "customer", "name"]);
    const phone = normalizePhone(pick(row, ["customerphone", "phone", "phonenumber"]));
    const serviceName = pick(row, ["service", "servicename", "item"]);
    const dateRaw = pick(row, ["date", "startdate", "appointmentdate"]);
    const timeRaw = pick(row, ["time", "starttime", "start"]) || "09:00";
    const statusRaw = pick(row, ["status"]).toLowerCase();
    if (!dateRaw) {
      skipped += 1;
      continue;
    }
    const date = normalizeDate(dateRaw);
    const time = normalizeTime(timeRaw);
    if (!date) {
      skipped += 1;
      continue;
    }
    let clientId: string | null = null;
    if (phone) {
      const found = await sql<{ id: string }>("select id from clients where phone = $1", [phone]);
      clientId = found[0]?.id ?? null;
    }
    if (!clientId && customer) {
      const found = await sql<{ id: string }>(
        "select id from clients where lower(name) = lower($1)",
        [customer],
      );
      if (found.length === 1) clientId = found[0].id;
    }
    const start = zonedLocalToUtc(date, time, settings.timezone);
    const duration = Number(pick(row, ["duration", "durationminutes"]).replace(/[^0-9]/g, "")) || 60;
    const status =
      statusRaw.includes("cancel")
        ? "cancelled"
        : statusRaw.includes("no")
          ? "no_show"
          : "completed";
    const id = newId();
    await sql(
      `insert into appointments
        (id, client_id, title, start_at, duration_minutes, status, source, imported_history)
       values ($1,$2,$3,$4,$5,$6,'import', true)`,
      [
        id,
        clientId,
        customer ? `${customer}${serviceName ? " · " + serviceName : ""}` : serviceName || "Imported appointment",
        start.toISOString(),
        duration,
        status,
      ],
    );
    if (serviceName) {
      const svc = await sql<{ id: string; default_price_cents: number; duration_minutes: number }>(
        "select id, default_price_cents, duration_minutes from services where lower(name) = lower($1)",
        [serviceName],
      );
      await sql(
        `insert into appointment_services (id, appointment_id, service_id, name, price_cents, duration_minutes)
         values ($1,$2,$3,$4,$5,$6)`,
        [
          newId(),
          id,
          svc[0]?.id ?? null,
          serviceName,
          svc[0]?.default_price_cents ?? 0,
          svc[0]?.duration_minutes ?? duration,
        ],
      );
    }
    created += 1;
  }
  const summary = `Square appointment history: ${created} imported (no money), ${skipped} skipped.`;
  await recordImport("square_appointments", summary);
  return summary;
}

export async function importHistoricalSheet(csv: string, defaultKind?: "income" | "expense"): Promise<string> {
  const rows = rowsToObjects(parseCsv(csv));
  const clients = await sql<{ id: string; name: string }>("select id, name from clients");
  let income = 0;
  let expenses = 0;
  let skipped = 0;
  for (const row of rows) {
    const kindRaw = (pick(row, ["kind", "type", "categorytype"]) || defaultKind || "").toLowerCase();
    const description = pick(row, ["description", "desc", "memo", "name"]);
    const amount = dollarsToCents(pick(row, ["amount", "total", "price"]));
    const date = normalizeDate(pick(row, ["date", "occurredon", "day"]));
    if (!description || !date || !amount) {
      skipped += 1;
      continue;
    }
    const kind = kindRaw.startsWith("exp") ? "expense" : kindRaw.startsWith("inc") || defaultKind === "income" ? "income" : defaultKind === "expense" ? "expense" : "";
    if (kind === "expense") {
      await sql(
        `insert into expenses (id, amount_cents, occurred_on, vendor, category, notes, historical)
         values ($1,$2,$3,$4,'Other',$5,true)`,
        [newId(), Math.abs(amount), date, description, description],
      );
      expenses += 1;
      continue;
    }
    if (kind !== "income" && !defaultKind) {
      // If no kind column, treat positive rows as income.
    }
    const method = parseMethod(description);
    const clientId = matchClientByFirstName(description, clients);
    const incomeId = newId();
    await sql(
      `insert into income
        (id, client_id, kind, description, occurred_on, price_cents, historical)
       values ($1,$2,'historical',$3,$4,$5,true)`,
      [incomeId, clientId, description, date, Math.abs(amount)],
    );
    if (method) {
      await sql(
        "insert into income_payments (id, income_id, method, amount_cents) values ($1,$2,$3,$4)",
        [newId(), incomeId, method, Math.abs(amount)],
      );
    }
    income += 1;
  }
  const summary = `Historical sheet: ${income} income, ${expenses} expenses, ${skipped} skipped. Money only — appointment history stays separate.`;
  await recordImport("historical", summary);
  return summary;
}

function parseMethod(description: string): string | null {
  const lower = description.toLowerCase();
  if (lower.includes("venmo")) return "venmo";
  if (lower.includes("cash")) return "cash";
  if (lower.includes("check")) return "check";
  if (lower.includes("card")) return "card";
  return null;
}

function matchClientByFirstName(
  description: string,
  clients: Array<{ id: string; name: string }>,
): string | null {
  const token = description.trim().split(/\s+/)[0]?.toLowerCase() ?? "";
  if (!token) return null;
  const matches = clients.filter((c) => firstName(c.name).toLowerCase() === token);
  return matches.length === 1 ? matches[0].id : null;
}

function normalizeDate(raw: string): string | null {
  const text = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(text)) return text.slice(0, 10);
  const mdy = text.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
  if (mdy) {
    const year = mdy[3].length === 2 ? `20${mdy[3]}` : mdy[3];
    return `${year}-${mdy[1].padStart(2, "0")}-${mdy[2].padStart(2, "0")}`;
  }
  const parsed = new Date(text);
  if (!Number.isNaN(parsed.getTime())) return parsed.toISOString().slice(0, 10);
  return null;
}

function normalizeTime(raw: string): string {
  const text = raw.trim();
  const ampm = text.match(/^(\d{1,2}):(\d{2})\s*([AaPp][Mm])$/);
  if (ampm) {
    let hour = Number(ampm[1]);
    const minute = ampm[2];
    const pm = ampm[3].toLowerCase() === "pm";
    if (pm && hour < 12) hour += 12;
    if (!pm && hour === 12) hour = 0;
    return `${String(hour).padStart(2, "0")}:${minute}`;
  }
  const hm = text.match(/^(\d{1,2}):(\d{2})/);
  if (hm) return `${hm[1].padStart(2, "0")}:${hm[2]}`;
  return "09:00";
}

async function recordImport(kind: string, summary: string): Promise<void> {
  await sql("insert into import_runs (id, kind, summary) values ($1,$2,$3)", [
    newId(),
    kind,
    summary,
  ]);
}
