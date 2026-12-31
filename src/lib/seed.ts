import { sqlReady } from "./db";
import { newId } from "./ids";
import { DEFAULT_TZ, addDays, todayInTz, zonedLocalToUtc } from "./tz";

export async function ensureSeed(): Promise<void> {
  const existing = await sqlReady<{ n: string }>("select count(*)::text as n from services");
  if (Number(existing[0]?.n ?? 0) > 0) return;
  await seedSampleData();
}

async function seedSampleData(): Promise<void> {
  const tz = DEFAULT_TZ;
  const today = todayInTz(tz);

  const services = [
    ["Gel manicure", 5000, 60],
    ["Pedicure", 4500, 50],
    ["Acrylic full set", 6000, 90],
    ["Acrylic fill", 4500, 75],
    ["Gel pedicure", 5500, 60],
    ["Removal", 1500, 20],
    ["Repair", 1000, 15],
  ] as const;

  const serviceIds: Record<string, string> = {};
  for (const [name, price, duration] of services) {
    const id = newId();
    serviceIds[name] = id;
    await sqlReady(
      "insert into services (id, name, default_price_cents, duration_minutes) values ($1, $2, $3, $4)",
      [id, name, price, duration],
    );
  }

  const clients = [
    ["Jenna Walsh", "+15550101001", "jenna.walsh@example.com", "Prefers short almond. Allergic to acetone-heavy removers.", true, false, 0],
    ["Kelsey Nguyen", "+15550101002", "kelsey.nguyen@example.com", "Usually books after 4pm.", true, false, 0],
    ["Maya Patel", "+15550101003", "maya.patel@example.com", "Loves chrome finishes.", true, false, 0],
    ["Brooke Ellis", "+15550101004", "brooke.ellis@example.com", "Has not opted in to texts yet.", false, false, 0],
    ["Hannah Cole", "+15550101005", "hannah.cole@example.com", "Replied STOP last month.", true, true, 0],
    ["Sofia Ramirez", "+15550101006", "sofia.ramirez@example.com", "Brings her sister sometimes.", true, false, 0],
    ["Emily Hart", "+15550101007", "emily.hart@example.com", "", true, false, 0],
    ["Lauren Brooks", "+15550101008", "lauren.brooks@example.com", "Has a $25 gift card credit.", true, false, 2500],
  ] as const;

  const clientIds: Record<string, string> = {};
  for (const [name, phone, email, notes, consent, optOut, credit] of clients) {
    const id = newId();
    clientIds[name] = id;
    await sqlReady(
      `insert into clients
        (id, name, phone, email, notes, sms_consent, sms_consent_at, sms_opt_out, sms_opt_out_at, credit_cents)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [
        id,
        name,
        phone,
        email,
        notes,
        consent,
        consent ? new Date().toISOString() : null,
        optOut,
        optOut ? new Date().toISOString() : null,
        credit,
      ],
    );
  }

  if (clientIds["Lauren Brooks"]) {
    await sqlReady(
      "insert into credit_ledger (id, client_id, delta_cents, note) values ($1,$2,$3,$4)",
      [newId(), clientIds["Lauren Brooks"], 2500, "Sample gift card balance"],
    );
  }

  type ApptSeed = {
    client: string | null;
    title: string;
    dayOffset: number;
    time: string;
    services: string[];
    status: string;
    confirmation: string;
    notes?: string;
    source?: string;
    history?: boolean;
  };

  const appts: ApptSeed[] = [
    { client: "Jenna Walsh", title: "Jenna Walsh · Gel manicure", dayOffset: 0, time: "10:00", services: ["Gel manicure"], status: "scheduled", confirmation: "confirmed" },
    { client: "Maya Patel", title: "Maya Patel · Pedicure", dayOffset: 0, time: "13:00", services: ["Pedicure"], status: "scheduled", confirmation: "pending" },
    { client: "Brooke Ellis", title: "Brooke Ellis · Acrylic full set", dayOffset: 0, time: "15:30", services: ["Acrylic full set"], status: "scheduled", confirmation: "pending", notes: "First acrylic set" },
    { client: null, title: "Calendar hold · consult", dayOffset: 0, time: "17:15", services: [], status: "scheduled", confirmation: "pending", source: "calendar", notes: "Created in Google Calendar. Attach a client before texting." },
    { client: "Kelsey Nguyen", title: "Kelsey Nguyen · Gel pedicure", dayOffset: 1, time: "16:00", services: ["Gel pedicure"], status: "scheduled", confirmation: "pending" },
    { client: "Sofia Ramirez", title: "Sofia Ramirez · Acrylic fill", dayOffset: 2, time: "11:00", services: ["Acrylic fill"], status: "scheduled", confirmation: "pending" },
    { client: "Emily Hart", title: "Emily Hart · Gel manicure + Repair", dayOffset: 3, time: "09:30", services: ["Gel manicure", "Repair"], status: "scheduled", confirmation: "pending" },
    { client: "Jenna Walsh", title: "Jenna Walsh · Pedicure", dayOffset: -1, time: "14:00", services: ["Pedicure"], status: "completed", confirmation: "confirmed" },
    { client: "Lauren Brooks", title: "Lauren Brooks · Gel manicure", dayOffset: -2, time: "10:30", services: ["Gel manicure"], status: "completed", confirmation: "confirmed" },
    { client: "Maya Patel", title: "Maya Patel · Removal", dayOffset: -3, time: "12:00", services: ["Removal"], status: "completed", confirmation: "confirmed" },
    { client: "Kelsey Nguyen", title: "Kelsey Nguyen · Gel manicure", dayOffset: -6, time: "15:00", services: ["Gel manicure"], status: "completed", confirmation: "confirmed" },
    { client: "Hannah Cole", title: "Hannah Cole · Pedicure", dayOffset: -8, time: "11:00", services: ["Pedicure"], status: "no_show", confirmation: "pending" },
    { client: "Sofia Ramirez", title: "Sofia Ramirez · Gel manicure", dayOffset: -4, time: "16:30", services: ["Gel manicure"], status: "cancelled", confirmation: "pending" },
  ];

  const appointmentIds: Record<string, string> = {};
  for (const appt of appts) {
    const id = newId();
    appointmentIds[`${appt.title}-${appt.dayOffset}`] = id;
    const date = addDays(today, appt.dayOffset);
    const start = zonedLocalToUtc(date, appt.time, tz);
    const duration = appt.services.reduce((sum, name) => {
      const svc = services.find((s) => s[0] === name);
      return sum + (svc?.[2] ?? 0);
    }, 0) || 30;
    await sqlReady(
      `insert into appointments
        (id, client_id, title, start_at, duration_minutes, notes, status, confirmation_status, source, imported_history)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [
        id,
        appt.client ? clientIds[appt.client] : null,
        appt.title,
        start.toISOString(),
        duration,
        appt.notes ?? "",
        appt.status,
        appt.confirmation,
        appt.source ?? "app",
        appt.history ?? false,
      ],
    );
    for (const name of appt.services) {
      const svc = services.find((s) => s[0] === name);
      await sqlReady(
        `insert into appointment_services (id, appointment_id, service_id, name, price_cents, duration_minutes)
         values ($1,$2,$3,$4,$5,$6)`,
        [newId(), id, serviceIds[name], name, svc?.[1] ?? 0, svc?.[2] ?? 0],
      );
    }
  }

  const checkouts: Array<{
    key: string;
    client: string;
    dayOffset: number;
    price: number;
    tip: number;
    discount?: number;
    method: string;
    credit?: number;
    kind?: string;
  }> = [
    { key: "Jenna Walsh · Pedicure--1", client: "Jenna Walsh", dayOffset: -1, price: 4500, tip: 800, method: "venmo" },
    { key: "Lauren Brooks · Gel manicure--2", client: "Lauren Brooks", dayOffset: -2, price: 5000, tip: 0, method: "credit", credit: 2500 },
    { key: "Maya Patel · Removal--3", client: "Maya Patel", dayOffset: -3, price: 1500, tip: 0, method: "cash" },
    { key: "Kelsey Nguyen · Gel manicure--6", client: "Kelsey Nguyen", dayOffset: -6, price: 5000, tip: 1000, method: "card" },
  ];

  for (const row of checkouts) {
    const incomeId = newId();
    const credit = row.credit ?? 0;
    const discount = row.discount ?? 0;
    await sqlReady(
      `insert into income
        (id, appointment_id, client_id, kind, description, occurred_on, price_cents, discount_cents, tip_cents, credit_redeemed_cents)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [
        incomeId,
        appointmentIds[row.key],
        clientIds[row.client],
        row.kind ?? "appointment",
        row.key.split("-")[0],
        addDays(today, row.dayOffset),
        row.price,
        discount,
        row.tip,
        credit,
      ],
    );
    const due = row.price - discount + row.tip - credit;
    if (credit > 0) {
      await sqlReady(
        "insert into income_payments (id, income_id, method, amount_cents) values ($1,$2,$3,$4)",
        [newId(), incomeId, "credit", credit],
      );
    }
    if (due > 0) {
      await sqlReady(
        "insert into income_payments (id, income_id, method, amount_cents) values ($1,$2,$3,$4)",
        [newId(), incomeId, row.method === "credit" ? "venmo" : row.method, due],
      );
    }
  }

  await sqlReady("update clients set credit_cents = 0 where id = $1", [clientIds["Lauren Brooks"]]);
  await sqlReady(
    "insert into credit_ledger (id, client_id, delta_cents, note) values ($1,$2,$3,$4)",
    [newId(), clientIds["Lauren Brooks"], -2500, "Credit redeemed on gel manicure"],
  );

  const feeId = newId();
  await sqlReady(
    `insert into income
      (id, appointment_id, client_id, kind, description, occurred_on, price_cents, tip_cents)
     values ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [
      feeId,
      appointmentIds["Hannah Cole · Pedicure--8"],
      clientIds["Hannah Cole"],
      "no_show_fee",
      "No-show fee · Hannah Cole",
      addDays(today, -8),
      1000,
      0,
    ],
  );
  await sqlReady(
    "insert into income_payments (id, income_id, method, amount_cents) values ($1,$2,$3,$4)",
    [newId(), feeId, "venmo", 1000],
  );

  const productId = newId();
  await sqlReady(
    `insert into income
      (id, client_id, kind, description, occurred_on, price_cents, tip_cents)
     values ($1,$2,$3,$4,$5,$6,$7)`,
    [productId, clientIds["Emily Hart"], "ad_hoc", "Cuticle oil", addDays(today, -5), 1200, 0],
  );
  await sqlReady(
    "insert into income_payments (id, income_id, method, amount_cents) values ($1,$2,$3,$4)",
    [newId(), productId, "cash", 1200],
  );

  const giftId = newId();
  await sqlReady(
    `insert into income
      (id, client_id, kind, description, occurred_on, price_cents, tip_cents)
     values ($1,$2,$3,$4,$5,$6,$7)`,
    [giftId, clientIds["Lauren Brooks"], "gift_card", "Gift card sold", addDays(today, -12), 2500, 0],
  );
  await sqlReady(
    "insert into income_payments (id, income_id, method, amount_cents) values ($1,$2,$3,$4)",
    [newId(), giftId, "venmo", 2500],
  );

  const expenses = [
    [4200, -2, "Sally Beauty", "Supplies", "Gel polish restock"],
    [1899, -5, "Amazon", "Equipment", "LED lamp bulbs"],
    [7500, -9, "Nail Tech Academy", "Education/Classes", "Chrome workshop"],
    [3500, -14, "State board", "Licensing", "License renewal"],
    [2200, -1, "Target", "Gifts", "Client thank-you cards"],
  ] as const;
  for (const [amount, offset, vendor, category, notes] of expenses) {
    await sqlReady(
      `insert into expenses (id, amount_cents, occurred_on, vendor, category, notes)
       values ($1,$2,$3,$4,$5,$6)`,
      [newId(), amount, addDays(today, offset), vendor, category, notes],
    );
  }

  await sqlReady(
    "insert into transfers (id, occurred_on, amount_cents, kind, description) values ($1,$2,$3,$4,$5)",
    [newId(), addDays(today, -7), 20000, "owner_draw", "Owner draw to personal checking"],
  );

  const year = Number(today.slice(0, 4));
  await sqlReady(
    "insert into tithing_paid (year, amount_cents) values ($1,$2) on conflict (year) do nothing",
    [year, 0],
  );

  await sqlReady(
    `insert into message_log
      (id, client_id, appointment_id, direction, kind, body, to_phone, status, idempotency_key)
     values ($1,$2,$3,'outbound','confirmation',$4,$5,'dry_run',$6)`,
    [
      newId(),
      clientIds["Jenna Walsh"],
      appointmentIds["Jenna Walsh · Gel manicure-0"],
      "Hi Jenna, you're booked with Done by Darcee for Gel manicure today at 10:00 AM. Reply C to confirm. Reply STOP to opt out.",
      "+15550101001",
      `seed-confirm-${appointmentIds["Jenna Walsh · Gel manicure-0"]}`,
    ],
  );

  await sqlReady(
    `insert into settings (key, value) values
      ('timezone', $1),
      ('reminder_hours', '24'),
      ('cancel_fee_cents', '1000'),
      ('business_name', 'Done by Darcee')
     on conflict (key) do nothing`,
    [tz],
  );
}
