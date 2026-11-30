-- =====================================================================
-- P8 Mileage Tracker (Peter's module, even-numbered migration)
-- Contract A, Business Activity Overview.
--   * mileage_trips          one row per business trip (auto, live GPS,
--                            address-to-address or manual)
--   * mileage_settings       single row: home base, rate, odometer,
--                            calendar feed, auto-log switch
--   * mileage_route_cache    cached driving distances per address pair (P4)
--   * mileage_geocode_cache  cached address lookups
-- Create-only: nothing here drops or alters existing objects.
-- =====================================================================

create table if not exists public.mileage_trips (
  id                uuid primary key default gen_random_uuid(),
  trip_date         date not null default current_date,
  miles             numeric(9,2) not null default 0 check (miles >= 0 and miles < 100000),
  from_address      text,
  to_address        text,
  purpose           text not null default 'Photo shoot',
  notes             text,
  mode              text not null default 'manual'
                    check (mode in ('auto', 'live', 'address', 'manual')),
  -- where an auto trip came from: calendar feed, appointments table or webhook
  source            text not null default 'manual'
                    check (source in ('manual', 'live', 'address', 'calendar', 'appointment', 'webhook')),
  source_ref        text,
  appointment_title text,
  appointment_start timestamptz,
  appointment_end   timestamptz,
  appointment_address text,
  distance_provider text,
  needs_review      boolean not null default false,
  review_reason     text,
  edited            boolean not null default false,  -- a person changed it; sync leaves it alone
  deleted_at        timestamptz,                     -- soft delete (hidden, kept for audit)
  created_by        uuid references auth.users(id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create unique index if not exists mileage_trips_source_ref_key
  on public.mileage_trips (source, source_ref) where source_ref is not null;
create index if not exists mileage_trips_date_idx on public.mileage_trips (trip_date desc);

create table if not exists public.mileage_settings (
  id                 smallint primary key default 1 check (id = 1),
  home_address       text,
  starting_odometer  numeric(10,1),
  odometer_year      int,
  rate_per_mile      numeric(6,4) not null default 0.76,   -- only used when rate_label <> 'IRS standard'
  rate_label         text not null default 'IRS standard', -- 'IRS standard' = IRS table by trip date
  timezone           text not null default 'America/New_York',
  calendar_ics_url   text,   -- secret iCal address of the shoot calendar (admin only)
  auto_log           boolean not null default true,
  lookback_days      int not null default 30 check (lookback_days between 1 and 366),
  last_synced_at     timestamptz,
  last_sync_summary  jsonb,
  updated_at         timestamptz not null default now()
);
insert into public.mileage_settings (id) values (1) on conflict (id) do nothing;

create table if not exists public.mileage_route_cache (
  origin_key   text not null,
  dest_key     text not null,
  meters       numeric not null,
  seconds      numeric,
  provider     text not null,
  created_at   timestamptz not null default now(),
  primary key (origin_key, dest_key)
);

create table if not exists public.mileage_geocode_cache (
  query_key    text primary key,
  lat          double precision not null,
  lon          double precision not null,
  label        text,
  provider     text not null,
  created_at   timestamptz not null default now()
);

-- updated_at triggers (touch_updated_at comes from 0001_foundation)
create trigger mileage_trips_touch before update on public.mileage_trips
  for each row execute function public.touch_updated_at();
create trigger mileage_settings_touch before update on public.mileage_settings
  for each row execute function public.touch_updated_at();

-- RLS: the photographer (admin) only. Customers and anon get nothing.
alter table public.mileage_trips enable row level security;
alter table public.mileage_settings enable row level security;
alter table public.mileage_route_cache enable row level security;
alter table public.mileage_geocode_cache enable row level security;

create policy "mileage trips admin" on public.mileage_trips
  for all using (public.is_admin()) with check (public.is_admin());
create policy "mileage settings admin" on public.mileage_settings
  for all using (public.is_admin()) with check (public.is_admin());
create policy "mileage route cache admin read" on public.mileage_route_cache
  for select using (public.is_admin());
create policy "mileage geocode cache admin read" on public.mileage_geocode_cache
  for select using (public.is_admin());

-- This project does not auto-grant table access (see docs/HANDOFFS.md).
grant select, insert, update, delete on public.mileage_trips, public.mileage_settings
  to authenticated, service_role;
grant select on public.mileage_route_cache, public.mileage_geocode_cache to authenticated;
grant select, insert, update, delete on public.mileage_route_cache, public.mileage_geocode_cache
  to service_role;
revoke all on public.mileage_trips, public.mileage_settings,
  public.mileage_route_cache, public.mileage_geocode_cache from anon;

-- Handoff 6: monthly totals for the Business Activity Overview (A4).
create or replace view public.mileage_monthly
with (security_invoker = true) as
  select to_char(date_trunc('month', trip_date), 'YYYY-MM') as month,
         round(sum(miles)::numeric, 1)                     as miles,
         count(*)::int                                     as trips
    from public.mileage_trips
   where deleted_at is null
   group by 1;
grant select on public.mileage_monthly to authenticated, service_role;
revoke all on public.mileage_monthly from anon;
