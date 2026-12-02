-- P4 / Contract D: travel time integration.
-- Extend the existing mileage route cache (do not duplicate it). Add a
-- 30-day freshness timestamp, a daily Google Routes call counter, and
-- scheduling toggles. No DROP / DELETE / TRUNCATE. Do not invent API keys.

alter table public.mileage_route_cache
  add column if not exists fetched_at timestamptz not null default now();

comment on column public.mileage_route_cache.fetched_at is
  'When this pair was last fetched. Reuse within 30 days; do not call Google again until it expires.';

create table if not exists public.mileage_google_routes_usage (
  day         date primary key,
  calls       integer not null default 0 check (calls >= 0),
  updated_at  timestamptz not null default now()
);

comment on table public.mileage_google_routes_usage is
  'Daily count of Google Routes API computeRoutes calls (America/New_York date). Used to enforce the cap.';

alter table public.mileage_google_routes_usage enable row level security;

create policy mileage_google_routes_usage_admin on public.mileage_google_routes_usage
  for all using (public.is_admin()) with check (public.is_admin());

grant select, insert, update on public.mileage_google_routes_usage to authenticated, service_role;
revoke all on public.mileage_google_routes_usage from anon;

-- Returns the new call count for today after incrementing, or -1 if the
-- cap has already been reached (no increment). Race-safe.
create or replace function public.claim_google_routes_call(cap integer)
returns integer
language plpgsql
set search_path = public
as $$
declare
  d date := (timezone('America/New_York', now()))::date;
  c integer;
  limit_cap integer := greatest(coalesce(cap, 0), 0);
begin
  if limit_cap <= 0 then
    return -1;
  end if;

  insert into public.mileage_google_routes_usage (day, calls, updated_at)
  values (d, 1, now())
  on conflict (day) do update
    set calls = public.mileage_google_routes_usage.calls + 1,
        updated_at = now()
    where public.mileage_google_routes_usage.calls < limit_cap
  returning calls into c;

  if c is null then
    return -1;
  end if;
  return c;
end;
$$;

comment on function public.claim_google_routes_call(integer) is
  'Atomically claim one Google Routes call for today if under cap. Returns new count, or -1 if capped.';

grant execute on function public.claim_google_routes_call(integer) to service_role;

alter table public.scheduling_settings
  add column if not exists use_google_maps boolean not null default true;

alter table public.scheduling_settings
  add column if not exists google_routes_daily_cap integer not null default 200
    check (google_routes_daily_cap >= 0 and google_routes_daily_cap <= 100000);

comment on column public.scheduling_settings.use_google_maps is
  'When true, use Google Routes for travel time if GOOGLE_MAPS_API_KEY is set. Default on; no effect without a key.';
comment on column public.scheduling_settings.google_routes_daily_cap is
  'Max Google computeRoutes calls per America/New_York day. Default 200. Further pairs fall back to OSRM.';
