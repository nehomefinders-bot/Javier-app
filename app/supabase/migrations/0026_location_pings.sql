-- Live Map: Javier's last shared position (opt-in "Share my location" only).
-- Admin-only via RLS. is_demo marks sample positions that are safe to delete.

create table if not exists public.location_pings (
  id           uuid primary key default gen_random_uuid(),
  lat          double precision not null check (lat between -90 and 90),
  lng          double precision not null check (lng between -180 and 180),
  accuracy     double precision,
  recorded_at  timestamptz not null default now(),
  created_by   uuid references auth.users(id) on delete set null,
  is_demo      boolean not null default false
);

create index if not exists location_pings_recorded_idx on public.location_pings (recorded_at desc);

alter table public.location_pings enable row level security;

drop policy if exists location_pings_admin on public.location_pings;
create policy location_pings_admin on public.location_pings
  for all using (public.is_admin()) with check (public.is_admin());

grant select, insert, delete on public.location_pings to authenticated, service_role;
revoke all on public.location_pings from anon;

comment on table public.location_pings is 'Opt-in location shares from the Live Map. Only saved while the admin presses "Share my location" with the page open.';
