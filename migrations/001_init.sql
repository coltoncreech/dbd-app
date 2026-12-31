create table if not exists app_secrets (
  name text primary key,
  value text not null,
  created_at timestamptz not null default now()
);

create table if not exists settings (
  key text primary key,
  value text not null
);

create table if not exists sessions (
  id text primary key,
  email text not null,
  name text not null default '',
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);

create table if not exists google_accounts (
  email text primary key,
  refresh_token_enc text,
  access_token_enc text,
  token_expiry timestamptz,
  calendar_id text,
  sync_token text,
  last_sync_at timestamptz,
  last_sync_error text
);

create table if not exists clients (
  id text primary key,
  name text not null,
  phone text not null default '',
  email text not null default '',
  notes text not null default '',
  sms_consent boolean not null default false,
  sms_consent_at timestamptz,
  sms_opt_out boolean not null default false,
  sms_opt_out_at timestamptz,
  credit_cents integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists clients_phone_unique
  on clients (phone)
  where phone <> '';

create table if not exists services (
  id text primary key,
  name text not null,
  default_price_cents integer not null default 0,
  duration_minutes integer not null default 60,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists appointments (
  id text primary key,
  client_id text references clients(id),
  title text not null default '',
  start_at timestamptz not null,
  duration_minutes integer not null default 60,
  notes text not null default '',
  status text not null default 'scheduled',
  confirmation_status text not null default 'pending',
  google_event_id text,
  google_calendar_id text,
  source text not null default 'app',
  imported_history boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists appointments_google_event
  on appointments (google_event_id)
  where google_event_id is not null;

create index if not exists appointments_start_at on appointments (start_at);
create index if not exists appointments_client_id on appointments (client_id);

create table if not exists appointment_services (
  id text primary key,
  appointment_id text not null references appointments(id),
  service_id text references services(id),
  name text not null,
  price_cents integer not null default 0,
  duration_minutes integer not null default 0
);

create table if not exists message_log (
  id text primary key,
  client_id text references clients(id),
  appointment_id text references appointments(id),
  direction text not null default 'outbound',
  kind text not null,
  body text not null,
  to_phone text not null default '',
  from_phone text not null default '',
  status text not null,
  idempotency_key text unique,
  provider_sid text,
  error text,
  created_at timestamptz not null default now()
);

create index if not exists message_log_client_id on message_log (client_id);
create index if not exists message_log_created_at on message_log (created_at desc);

create table if not exists income (
  id text primary key,
  appointment_id text references appointments(id),
  client_id text references clients(id),
  kind text not null,
  description text not null default '',
  occurred_on date not null,
  price_cents integer not null default 0,
  discount_cents integer not null default 0,
  tip_cents integer not null default 0,
  credit_redeemed_cents integer not null default 0,
  notes text not null default '',
  historical boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists income_occurred_on on income (occurred_on);
create index if not exists income_client_id on income (client_id);

create table if not exists income_payments (
  id text primary key,
  income_id text not null references income(id),
  method text not null,
  amount_cents integer not null
);

create table if not exists credit_ledger (
  id text primary key,
  client_id text not null references clients(id),
  delta_cents integer not null,
  income_id text references income(id),
  note text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists expenses (
  id text primary key,
  amount_cents integer not null,
  occurred_on date not null,
  vendor text not null default '',
  category text not null default 'Other',
  notes text not null default '',
  receipt_bytes bytea,
  receipt_mime text,
  historical boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists expenses_occurred_on on expenses (occurred_on);

create table if not exists transfers (
  id text primary key,
  occurred_on date not null,
  amount_cents integer not null,
  kind text not null,
  description text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists tithing_paid (
  year integer primary key,
  amount_cents integer not null default 0,
  updated_at timestamptz not null default now()
);

create table if not exists import_runs (
  id text primary key,
  kind text not null,
  filename text not null default '',
  summary text not null default '',
  created_at timestamptz not null default now()
);
