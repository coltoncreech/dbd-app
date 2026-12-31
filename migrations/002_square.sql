alter table clients add column if not exists square_customer_id text;

alter table services add column if not exists square_variation_id text;
alter table services add column if not exists square_variation_version bigint;
alter table services add column if not exists square_item_name text;

alter table appointments add column if not exists square_booking_id text;
alter table appointments add column if not exists square_booking_version integer;
alter table appointments add column if not exists square_created_by_app boolean not null default false;
alter table appointments add column if not exists square_sync_status text not null default '';
alter table appointments add column if not exists square_sync_error text not null default '';

create unique index if not exists appointments_square_booking
  on appointments (square_booking_id)
  where square_booking_id is not null;

create table if not exists square_accounts (
  merchant_id text primary key,
  access_token_enc text,
  refresh_token_enc text,
  token_expiry timestamptz,
  location_id text,
  team_member_id text,
  team_member_name text,
  support_seller_level_writes boolean,
  allow_user_cancel boolean,
  booking_enabled boolean,
  last_sync_at timestamptz,
  last_sync_error text,
  connected_at timestamptz not null default now()
);

create table if not exists square_catalog_services (
  variation_id text primary key,
  item_id text not null default '',
  name text not null,
  variation_name text not null default '',
  version bigint not null default 0,
  duration_minutes integer not null default 0,
  price_cents integer not null default 0,
  available_for_booking boolean not null default true,
  updated_at timestamptz not null default now()
);
