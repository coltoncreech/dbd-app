alter table google_accounts add column if not exists granted_scopes text;

create table if not exists personal_calendars (
  calendar_id text primary key,
  name text not null,
  primary_calendar boolean not null default false,
  selected boolean not null default false
);

create table if not exists personal_events (
  event_key text primary key,
  calendar_id text not null,
  event_id text not null,
  title text not null default '',
  start_at timestamptz not null,
  end_at timestamptz not null,
  all_day boolean not null default false,
  updated_at timestamptz not null default now()
);

create index if not exists personal_events_range on personal_events (start_at, end_at);
