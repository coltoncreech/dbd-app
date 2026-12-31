import { sql } from "./db";
import { decryptSecret, encryptSecret } from "./crypto";
import { newId } from "./ids";
import { firstName, normalizePhone } from "./phone";

export const SQUARE_SCOPES = [
  "APPOINTMENTS_READ",
  "APPOINTMENTS_WRITE",
  "APPOINTMENTS_ALL_READ",
  "APPOINTMENTS_BUSINESS_SETTINGS_READ",
  "CUSTOMERS_READ",
  "CUSTOMERS_WRITE",
  "ITEMS_READ",
  "MERCHANT_PROFILE_READ",
] as const;

const SQUARE_VERSION = "2026-12-16";

export type SquareSyncResult = {
  status: "synced" | "dry-run" | "skipped" | "error";
  warning?: string;
  bookingId?: string;
};

type SquareAccount = {
  merchant_id: string;
  access_token_enc: string | null;
  refresh_token_enc: string | null;
  token_expiry: string | null;
  location_id: string | null;
  team_member_id: string | null;
  team_member_name: string | null;
  support_seller_level_writes: boolean | null;
  allow_user_cancel: boolean | null;
  booking_enabled: boolean | null;
  last_sync_at: string | null;
  last_sync_error: string | null;
};

export function squareConfigured(): boolean {
  return Boolean(
    process.env.SQUARE_APPLICATION_ID?.trim() && process.env.SQUARE_APPLICATION_SECRET?.trim(),
  );
}

export function squareEnvironment(): "production" | "sandbox" {
  return process.env.SQUARE_ENVIRONMENT?.trim().toLowerCase() === "sandbox" ? "sandbox" : "production";
}

export function squareBaseUrl(): string {
  return squareEnvironment() === "sandbox"
    ? "https://connect.squareupsandbox.com"
    : "https://connect.squareup.com";
}

export function squareRedirectUri(request: Request): string {
  const configured = process.env.SQUARE_REDIRECT_URI?.trim();
  if (configured) return configured;
  const url = new URL(request.url);
  const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  if (forwardedHost) url.host = forwardedHost;
  if (forwardedProto) url.protocol = `${forwardedProto}:`;
  return new URL("/api/square/callback", url).toString();
}

export async function squareStatus() {
  const account = await loadAccount();
  const connected = Boolean(account?.refresh_token_enc && squareConfigured());
  return {
    mode: connected ? "live" : "dry-run",
    configured: squareConfigured(),
    connected,
    environment: squareEnvironment(),
    merchantId: account?.merchant_id ?? null,
    locationId: account?.location_id ?? null,
    teamMemberName: account?.team_member_name ?? null,
    supportSellerLevelWrites: account?.support_seller_level_writes ?? null,
    allowUserCancel: account?.allow_user_cancel ?? null,
    bookingEnabled: account?.booking_enabled ?? null,
    lastSyncAt: account?.last_sync_at ?? null,
    lastSyncError: account?.last_sync_error ?? null,
    scopes: [...SQUARE_SCOPES],
  };
}

export async function storeSquareTokens(opts: {
  merchantId: string;
  accessToken: string;
  refreshToken?: string;
  expiresAt?: string;
}): Promise<void> {
  const accessEnc = await encryptSecret(opts.accessToken);
  const refreshEnc = opts.refreshToken ? await encryptSecret(opts.refreshToken) : null;
  await sql(
    `insert into square_accounts (merchant_id, access_token_enc, refresh_token_enc, token_expiry)
     values ($1,$2,$3,$4)
     on conflict (merchant_id) do update set
       access_token_enc = excluded.access_token_enc,
       token_expiry = excluded.token_expiry,
       refresh_token_enc = coalesce(excluded.refresh_token_enc, square_accounts.refresh_token_enc)`,
    [opts.merchantId, accessEnc, refreshEnc, opts.expiresAt ?? null],
  );
}

export async function refreshSquareProfile(): Promise<void> {
  const account = await loadAccount();
  if (!account) return;
  const locations = await squareFetch<{ locations?: Array<{ id: string; status?: string }> }>("/v2/locations");
  const location =
    locations.locations?.find((item) => item.status === "ACTIVE") ?? locations.locations?.[0];
  const profile = await squareFetch<{
    business_booking_profile?: {
      support_seller_level_writes?: boolean;
      allow_user_cancel?: boolean;
      booking_enabled?: boolean;
    };
  }>("/v2/bookings/business-booking-profile");
  const team = await squareFetch<{
    team_member_booking_profiles?: Array<{ team_member_id: string; display_name?: string; is_bookable?: boolean }>;
  }>("/v2/bookings/team-member-booking-profiles?bookable_only=true");
  const member = team.team_member_booking_profiles?.find((item) => item.is_bookable) ?? team.team_member_booking_profiles?.[0];
  await sql(
    `update square_accounts set
       location_id = $1,
       team_member_id = $2,
       team_member_name = $3,
       support_seller_level_writes = $4,
       allow_user_cancel = $5,
       booking_enabled = $6
     where merchant_id = $7`,
    [
      location?.id ?? null,
      member?.team_member_id ?? null,
      member?.display_name ?? null,
      profile.business_booking_profile?.support_seller_level_writes ?? null,
      profile.business_booking_profile?.allow_user_cancel ?? null,
      profile.business_booking_profile?.booking_enabled ?? null,
      account.merchant_id,
    ],
  );
}

export async function importSquareCatalog(): Promise<number> {
  let cursor: string | undefined;
  let count = 0;
  do {
    const body: Record<string, unknown> = {
      product_types: ["APPOINTMENTS_SERVICE"],
      limit: 100,
    };
    if (cursor) body.cursor = cursor;
    const page = await squareFetch<{
      items?: Array<{
        id: string;
        item_data?: {
          name?: string;
          variations?: Array<{
            id: string;
            version?: number;
            item_variation_data?: {
              name?: string;
              service_duration?: number;
              available_for_booking?: boolean;
              price_money?: { amount?: number };
            };
          }>;
        };
      }>;
      cursor?: string;
    }>("/v2/catalog/search-catalog-items", { method: "POST", body });
    for (const item of page.items ?? []) {
      for (const variation of item.item_data?.variations ?? []) {
        const data = variation.item_variation_data;
        const name = [item.item_data?.name, data?.name && data.name !== "Regular" ? data.name : ""]
          .filter(Boolean)
          .join(" · ");
        await sql(
          `insert into square_catalog_services
             (variation_id, item_id, name, variation_name, version, duration_minutes, price_cents, available_for_booking, updated_at)
           values ($1,$2,$3,$4,$5,$6,$7,$8,now())
           on conflict (variation_id) do update set
             name = excluded.name,
             variation_name = excluded.variation_name,
             version = excluded.version,
             duration_minutes = excluded.duration_minutes,
             price_cents = excluded.price_cents,
             available_for_booking = excluded.available_for_booking,
             updated_at = now()`,
          [
            variation.id,
            item.id,
            name || "Square service",
            data?.name ?? "",
            variation.version ?? 0,
            Math.round((data?.service_duration ?? 0) / 60000),
            data?.price_money?.amount ?? 0,
            data?.available_for_booking !== false,
          ],
        );
        count += 1;
      }
    }
    cursor = page.cursor;
  } while (cursor);

  const services = await sql<{ id: string; name: string; square_variation_id: string | null }>(
    "select id, name, square_variation_id from services",
  );
  const catalog = await sql<{ variation_id: string; name: string; version: number }>(
    "select variation_id, name, version from square_catalog_services",
  );
  for (const service of services) {
    if (service.square_variation_id) {
      const match = catalog.find((item) => item.variation_id === service.square_variation_id);
      if (match) {
        await sql("update services set square_variation_version = $1, square_item_name = $2 where id = $3", [
          match.version,
          match.name,
          service.id,
        ]);
      }
      continue;
    }
    const match = catalog.find((item) => item.name.toLowerCase() === service.name.toLowerCase());
    if (match) {
      await sql(
        "update services set square_variation_id = $1, square_variation_version = $2, square_item_name = $3 where id = $4",
        [match.variation_id, match.version, match.name, service.id],
      );
    }
  }
  return count;
}

export async function syncAppointmentToSquare(
  appointmentId: string,
  action: "create" | "update" | "cancel",
): Promise<SquareSyncResult> {
  const status = await squareStatus();
  if (status.mode !== "live") {
    await markSquare(appointmentId, "dry-run", "Square dry-run: not in Square — no texts");
    return { status: "dry-run", warning: "Square dry-run: not in Square — no texts" };
  }

  const appt = await loadAppointment(appointmentId);
  if (!appt) return { status: "skipped" };
  if (!appt.client_id) {
    const warning = "Not in Square — no texts. Attach a client first.";
    await markSquare(appointmentId, "skipped", warning);
    return { status: "skipped", warning };
  }

  try {
    if (action === "cancel") return await cancelSquareBooking(appt);
    if (appt.square_booking_id && appt.square_created_by_app) return await updateSquareBooking(appt);
    if (appt.square_booking_id && !appt.square_created_by_app) {
      const warning =
        "This booking was made in Square, and the free plan only lets the app change bookings it created. The app and Calendar were updated. Square was left as it was.";
      await markSquare(appointmentId, "synced", warning);
      return { status: "error", warning, bookingId: appt.square_booking_id };
    }
    return await createSquareBooking(appt);
  } catch (error) {
    const warning = friendlySquareError(error);
    await markSquare(appointmentId, "error", warning);
    return { status: "error", warning };
  }
}

export async function syncSquareBookings(): Promise<{ mode: string; imported: number; updated: number; error?: string }> {
  const status = await squareStatus();
  if (status.mode !== "live") return { mode: "dry-run", imported: 0, updated: 0 };
  try {
    await refreshSquareProfile();
    await importSquareCatalog();
    const account = await loadAccount();
    let imported = 0;
    let updated = 0;
    const start = new Date();
    start.setMonth(start.getMonth() - 12);
    const end = new Date();
    end.setMonth(end.getMonth() + 6);
    for (let cursor = new Date(start); cursor < end; ) {
      const windowEnd = new Date(cursor);
      windowEnd.setDate(windowEnd.getDate() + 30);
      const chunkEnd = windowEnd < end ? windowEnd : end;
      const result = await listBookings(cursor.toISOString(), chunkEnd.toISOString(), account?.location_id ?? undefined);
      for (const booking of result) {
        const outcome = await applyRemoteBooking(booking);
        if (outcome === "imported") imported += 1;
        if (outcome === "updated") updated += 1;
      }
      cursor = chunkEnd;
    }
    if (account) {
      await sql(
        "update square_accounts set last_sync_at = now(), last_sync_error = null where merchant_id = $1",
        [account.merchant_id],
      );
    }
    return { mode: "live", imported, updated };
  } catch (error) {
    const message = friendlySquareError(error);
    const account = await loadAccount();
    if (account) {
      await sql("update square_accounts set last_sync_error = $1 where merchant_id = $2", [
        message,
        account.merchant_id,
      ]);
    }
    return { mode: "live", imported: 0, updated: 0, error: message };
  }
}

async function createSquareBooking(appt: AppointmentRecord): Promise<SquareSyncResult> {
  const account = await requireAccount();
  if (!appt.phone) {
    throw new Error("Square needs a phone number on the client before it can text.");
  }
  const customerId = await ensureSquareCustomer(appt);
  const segments = await bookingSegments(appt, account.team_member_id);
  const available = await slotAvailable(appt.start_at, account.location_id, segments);
  if (!available) {
    throw new Error("Square says that time isn't available");
  }
  const created = await squareFetch<{ booking?: SquareBooking }>("/v2/bookings", {
    method: "POST",
    body: {
      idempotency_key: `booking-create:${appt.id}`,
      booking: {
        location_id: account.location_id,
        customer_id: customerId,
        start_at: new Date(appt.start_at).toISOString(),
        customer_note: appt.notes || undefined,
        appointment_segments: segments,
      },
    },
  });
  if (!created.booking?.id) throw new Error("Square did not return a booking.");
  await sql(
    `update appointments set
       square_booking_id = $1,
       square_booking_version = $2,
       square_created_by_app = true,
       square_sync_status = 'synced',
       square_sync_error = '',
       updated_at = now()
     where id = $3`,
    [created.booking.id, created.booking.version ?? 0, appt.id],
  );
  return { status: "synced", bookingId: created.booking.id };
}

async function updateSquareBooking(appt: AppointmentRecord): Promise<SquareSyncResult> {
  if (appt.status === "cancelled") return cancelSquareBooking(appt);
  const account = await requireAccount();
  const current = await squareFetch<{ booking?: SquareBooking }>(`/v2/bookings/${appt.square_booking_id}`);
  const version = current.booking?.version ?? appt.square_booking_version ?? 0;
  const nextStart = new Date(appt.start_at).toISOString();
  const currentStart = current.booking?.start_at ? new Date(current.booking.start_at).toISOString() : "";
  const segments = await bookingSegments(appt, account.team_member_id);
  if (nextStart !== currentStart) {
    const available = await slotAvailable(appt.start_at, account.location_id, segments);
    if (!available) throw new Error("Square says that time isn't available");
  }
  const remoteServices = (current.booking?.appointment_segments ?? [])
    .map((segment) => segment.service_variation_id ?? "")
    .join(",");
  const localServices = segments.map((segment) => segment.service_variation_id).join(",");
  const booking: Record<string, unknown> = {
    version,
    start_at: nextStart,
    customer_note: appt.notes || undefined,
  };
  if (remoteServices !== localServices) booking.appointment_segments = segments;
  const updated = await squareFetch<{ booking?: SquareBooking }>(`/v2/bookings/${appt.square_booking_id}`, {
    method: "PUT",
    body: {
      idempotency_key: `booking-update:${appt.id}:${nextStart}:${localServices}:${version}`,
      booking,
    },
  });
  await sql(
    `update appointments set
       square_booking_version = $1,
       square_sync_status = 'synced',
       square_sync_error = '',
       updated_at = now()
     where id = $2`,
    [updated.booking?.version ?? version, appt.id],
  );
  return { status: "synced", bookingId: appt.square_booking_id ?? undefined };
}

async function cancelSquareBooking(appt: AppointmentRecord): Promise<SquareSyncResult> {
  if (!appt.square_booking_id) {
    const warning = "Not in Square — no texts";
    await markSquare(appt.id, "skipped", warning);
    return { status: "skipped", warning };
  }
  if (!appt.square_created_by_app) {
    const warning =
      "This booking was made in Square, and the free plan only lets the app change bookings it created. Cancel it in Square if the client should get Square's cancellation text.";
    await markSquare(appt.id, "synced", warning);
    return { status: "error", warning, bookingId: appt.square_booking_id };
  }
  const account = await loadAccount();
  if (account?.allow_user_cancel === false) {
    throw new Error("Square does not allow this booking to be cancelled from the app. Cancel it in Square.");
  }
  const current = await squareFetch<{ booking?: SquareBooking }>(`/v2/bookings/${appt.square_booking_id}`);
  const version = current.booking?.version ?? appt.square_booking_version ?? 0;
  await squareFetch(`/v2/bookings/${appt.square_booking_id}/cancel`, {
    method: "POST",
    body: {
      idempotency_key: `booking-cancel:${appt.id}:${appt.square_booking_id}`,
      booking_version: version,
    },
  });
  await markSquare(appt.id, "synced", "");
  return { status: "synced", bookingId: appt.square_booking_id };
}

async function ensureSquareCustomer(appt: AppointmentRecord): Promise<string> {
  if (appt.square_customer_id) return appt.square_customer_id;
  const phone = normalizePhone(appt.phone);
  const search = await squareFetch<{ customers?: Array<{ id: string }> }>("/v2/customers/search", {
    method: "POST",
    body: { query: { filter: { phone_number: { exact: phone } } }, limit: 1 },
  });
  let customerId = search.customers?.[0]?.id;
  if (!customerId) {
    const parts = appt.client_name.trim().split(/\s+/);
    const created = await squareFetch<{ customer?: { id: string } }>("/v2/customers", {
      method: "POST",
      body: {
        idempotency_key: `customer:${appt.client_id}`,
        given_name: firstName(appt.client_name) || appt.client_name,
        family_name: parts.slice(1).join(" ") || undefined,
        phone_number: phone,
        email_address: appt.email || undefined,
      },
    });
    customerId = created.customer?.id;
  }
  if (!customerId) throw new Error("Square could not find or create this client.");
  await sql("update clients set square_customer_id = $1, updated_at = now() where id = $2", [
    customerId,
    appt.client_id,
  ]);
  return customerId;
}

async function bookingSegments(appt: AppointmentRecord, teamMemberId: string | null) {
  if (!teamMemberId) throw new Error("Square has no bookable team member for this account.");
  const services = await sql<{
    name: string;
    square_variation_id: string | null;
    square_variation_version: string | number | null;
  }>(
    `select s.name, s.square_variation_id, s.square_variation_version
     from appointment_services aps
     join services s on s.id = aps.service_id
     where aps.appointment_id = $1`,
    [appt.id],
  );
  if (services.length === 0) throw new Error("Choose a service that is mapped to Square.");
  return services.map((service) => {
    if (!service.square_variation_id || service.square_variation_version == null) {
      throw new Error(`Map ${service.name} to a Square service in Settings before Square can text.`);
    }
    return {
      team_member_id: teamMemberId,
      service_variation_id: service.square_variation_id,
      service_variation_version: Number(service.square_variation_version),
    };
  });
}

async function slotAvailable(
  startAt: string,
  locationId: string | null,
  segments: Array<{ service_variation_id: string; team_member_id: string }>,
): Promise<boolean> {
  if (!locationId) return true;
  const start = new Date(startAt);
  const rangeStart = new Date(start.getTime() - 12 * 60 * 60 * 1000);
  const rangeEnd = new Date(rangeStart.getTime() + 25 * 60 * 60 * 1000);
  const result = await squareFetch<{ availabilities?: Array<{ start_at?: string }> }>(
    "/v2/bookings/availability/search",
    {
      method: "POST",
      body: {
        query: {
          filter: {
            start_at_range: { start_at: rangeStart.toISOString(), end_at: rangeEnd.toISOString() },
            location_id: locationId,
            segment_filters: segments.map((segment) => ({
              service_variation_id: segment.service_variation_id,
              team_member_id_filter: { any: [segment.team_member_id] },
            })),
          },
        },
      },
    },
  );
  const wanted = start.toISOString();
  return (result.availabilities ?? []).some((slot) => slot.start_at && new Date(slot.start_at).toISOString() === wanted);
}

async function listBookings(startAtMin: string, startAtMax: string, locationId?: string): Promise<SquareBooking[]> {
  const bookings: SquareBooking[] = [];
  let cursor: string | undefined;
  do {
    const params = new URLSearchParams({
      start_at_min: startAtMin,
      start_at_max: startAtMax,
      limit: "100",
    });
    if (locationId) params.set("location_id", locationId);
    if (cursor) params.set("cursor", cursor);
    const page = await squareFetch<{ bookings?: SquareBooking[]; cursor?: string }>(`/v2/bookings?${params}`);
    bookings.push(...(page.bookings ?? []));
    cursor = page.cursor;
  } while (cursor);
  return bookings;
}

async function applyRemoteBooking(booking: SquareBooking): Promise<"imported" | "updated" | "ignored"> {
  if (!booking.id || !booking.start_at) return "ignored";
  const existing = await sql<{ id: string; square_created_by_app: boolean }>(
    "select id, square_created_by_app from appointments where square_booking_id = $1",
    [booking.id],
  );
  const cancelled = (booking.status ?? "").startsWith("CANCELLED");
  const duration =
    booking.appointment_segments?.reduce((sum, segment) => sum + (segment.duration_minutes ?? 0), 0) || 60;
  if (existing[0]) {
    await sql(
      `update appointments set
         start_at = $1,
         duration_minutes = $2,
         status = case when $3 then 'cancelled' else status end,
         square_booking_version = $4,
         square_sync_status = 'synced',
         square_sync_error = '',
         updated_at = now()
       where id = $5`,
      [booking.start_at, duration, cancelled, booking.version ?? 0, existing[0].id],
    );
    await pushImportedAppointment(existing[0].id);
    return "updated";
  }

  let clientId: string | null = null;
  if (booking.customer_id) {
    const linked = await sql<{ id: string }>("select id from clients where square_customer_id = $1", [
      booking.customer_id,
    ]);
    clientId = linked[0]?.id ?? null;
    if (!clientId) {
      const customer = await squareFetch<{
        customer?: { given_name?: string; family_name?: string; phone_number?: string; email_address?: string };
      }>(`/v2/customers/${booking.customer_id}`).catch(() => null);
      const phone = normalizePhone(customer?.customer?.phone_number);
      if (phone) {
        const byPhone = await sql<{ id: string }>("select id from clients where phone = $1", [phone]);
        clientId = byPhone[0]?.id ?? null;
      }
      if (!clientId && customer?.customer) {
        clientId = newId();
        const name = [customer.customer.given_name, customer.customer.family_name].filter(Boolean).join(" ") || "Square client";
        await sql(
          `insert into clients (id, name, phone, email, square_customer_id)
           values ($1,$2,$3,$4,$5)`,
          [clientId, name, phone, customer.customer.email_address ?? "", booking.customer_id],
        );
      }
    }
  }

  const id = newId();
  const past = new Date(booking.start_at).getTime() < Date.now();
  await sql(
    `insert into appointments
      (id, client_id, title, start_at, duration_minutes, notes, status, source, imported_history,
       square_booking_id, square_booking_version, square_created_by_app, square_sync_status)
     values ($1,$2,$3,$4,$5,$6,$7,'square',$8,$9,$10,false,'synced')`,
    [
      id,
      clientId,
      clientId ? "Square booking" : "Square booking · needs client",
      booking.start_at,
      duration,
      booking.customer_note ?? "",
      cancelled ? "cancelled" : past ? "completed" : "scheduled",
      past,
      booking.id,
      booking.version ?? 0,
    ],
  );
  for (const segment of booking.appointment_segments ?? []) {
    const mapped = segment.service_variation_id
      ? await sql<{ id: string; name: string; default_price_cents: number; duration_minutes: number }>(
          "select id, name, default_price_cents, duration_minutes from services where square_variation_id = $1",
          [segment.service_variation_id],
        )
      : [];
    await sql(
      `insert into appointment_services (id, appointment_id, service_id, name, price_cents, duration_minutes)
       values ($1,$2,$3,$4,$5,$6)`,
      [
        newId(),
        id,
        mapped[0]?.id ?? null,
        mapped[0]?.name ?? "Square service",
        mapped[0]?.default_price_cents ?? 0,
        segment.duration_minutes ?? mapped[0]?.duration_minutes ?? 0,
      ],
    );
  }
  await pushImportedAppointment(id);
  return "imported";
}

async function pushImportedAppointment(appointmentId: string): Promise<void> {
  const { pushAppointment } = await import("./calendar");
  await pushAppointment(appointmentId).catch(() => undefined);
}

async function squareFetch<T>(
  path: string,
  init?: { method?: string; body?: unknown },
): Promise<T> {
  const token = await accessToken();
  const response = await fetch(`${squareBaseUrl()}${path}`, {
    method: init?.method ?? "GET",
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
      "Square-Version": SQUARE_VERSION,
    },
    body: init?.body ? JSON.stringify(init.body) : undefined,
  });
  const json = (await response.json().catch(() => ({}))) as T & {
    errors?: Array<{ detail?: string; code?: string; category?: string }>;
  };
  if (!response.ok) {
    const detail = json.errors?.map((error) => error.detail || error.code).filter(Boolean).join(" ");
    throw new Error(detail || `Square error ${response.status}`);
  }
  return json;
}

async function accessToken(): Promise<string> {
  const account = await loadAccount();
  if (!account?.refresh_token_enc) throw new Error("Square is not connected.");
  if (
    account.access_token_enc &&
    account.token_expiry &&
    new Date(account.token_expiry).getTime() > Date.now() + 5 * 60 * 1000
  ) {
    return decryptSecret(account.access_token_enc);
  }
  const refresh = await decryptSecret(account.refresh_token_enc);
  const response = await fetch(`${squareBaseUrl()}/oauth2/token`, {
    method: "POST",
    headers: { "content-type": "application/json", "Square-Version": SQUARE_VERSION },
    body: JSON.stringify({
      client_id: process.env.SQUARE_APPLICATION_ID!.trim(),
      client_secret: process.env.SQUARE_APPLICATION_SECRET!.trim(),
      grant_type: "refresh_token",
      refresh_token: refresh,
      scopes: [...SQUARE_SCOPES],
    }),
  });
  const json = (await response.json()) as {
    access_token?: string;
    refresh_token?: string;
    expires_at?: string;
    merchant_id?: string;
  };
  if (!json.access_token) throw new Error("Square token refresh failed.");
  await storeSquareTokens({
    merchantId: json.merchant_id || account.merchant_id,
    accessToken: json.access_token,
    refreshToken: json.refresh_token,
    expiresAt: json.expires_at,
  });
  return json.access_token;
}

async function loadAccount(): Promise<SquareAccount | null> {
  const rows = await sql<SquareAccount>(
    `select merchant_id, access_token_enc, refresh_token_enc, token_expiry, location_id, team_member_id,
            team_member_name, support_seller_level_writes, allow_user_cancel, booking_enabled,
            last_sync_at, last_sync_error
     from square_accounts order by connected_at desc limit 1`,
  );
  return rows[0] ?? null;
}

async function requireAccount(): Promise<SquareAccount & { location_id: string }> {
  const account = await loadAccount();
  if (!account?.location_id) {
    await refreshSquareProfile();
  }
  const fresh = await loadAccount();
  if (!fresh?.location_id) throw new Error("Square location is not ready yet. Reconnect Square in Settings.");
  return fresh as SquareAccount & { location_id: string };
}

type AppointmentRecord = {
  id: string;
  client_id: string | null;
  client_name: string;
  phone: string;
  email: string;
  square_customer_id: string | null;
  start_at: string;
  notes: string;
  status: string;
  square_booking_id: string | null;
  square_booking_version: number | null;
  square_created_by_app: boolean;
};

type SquareBooking = {
  id?: string;
  version?: number;
  status?: string;
  start_at?: string;
  customer_id?: string;
  customer_note?: string;
  appointment_segments?: Array<{ duration_minutes?: number; service_variation_id?: string }>;
};

async function loadAppointment(id: string): Promise<AppointmentRecord | null> {
  const rows = await sql<AppointmentRecord>(
    `select a.id, a.client_id, coalesce(c.name, '') as client_name, coalesce(c.phone, '') as phone,
            coalesce(c.email, '') as email, c.square_customer_id, a.start_at, a.notes, a.status,
            a.square_booking_id, a.square_booking_version, a.square_created_by_app
     from appointments a
     left join clients c on c.id = a.client_id
     where a.id = $1`,
    [id],
  );
  return rows[0] ?? null;
}

async function markSquare(appointmentId: string, status: string, error: string): Promise<void> {
  await sql(
    "update appointments set square_sync_status = $1, square_sync_error = $2, updated_at = now() where id = $3",
    [status, error, appointmentId],
  );
}

export function friendlySquareError(error: unknown): string {
  const message = error instanceof Error ? error.message : "Square request failed";
  if (
    message.startsWith("Square") ||
    message.startsWith("Map ") ||
    message.startsWith("Choose ") ||
    message.startsWith("Not in Square") ||
    message.startsWith("This booking")
  ) {
    return message;
  }
  const lower = message.toLowerCase();
  if (lower.includes("isn't available") || lower.includes("not available") || lower.includes("availability")) {
    return "Square says that time isn't available";
  }
  if (lower.includes("overlap") || lower.includes("conflict") || lower.includes("double")) {
    return "Square says that time overlaps another booking";
  }
  if (lower.includes("subscription does not support")) {
    return "Square blocked this write. The free plan only allows buyer-level bookings.";
  }
  if (lower.includes("cancel")) {
    return "Square could not cancel this booking. The free plan only cancels bookings this app created, and only when Square allows client cancellations.";
  }
  if (lower.includes("phone")) return "Square needs a phone number on the client before it can text.";
  return `Square error: ${message}`;
}
