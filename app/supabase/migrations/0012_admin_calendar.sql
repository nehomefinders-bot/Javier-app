-- =====================================================================
-- Peter (P6): admin calendar blocks, slot override, ready-for-upload
-- on appointments. Create-only: blocks are soft-removed (deleted_at),
-- never hard-deleted.
-- =====================================================================

create table if not exists public.availability_blocks (
  id          uuid primary key default gen_random_uuid(),
  title       text not null default 'Unavailable',
  starts_at   timestamptz not null,
  ends_at     timestamptz not null,
  all_day     boolean not null default false,
  notes       text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  check (ends_at >= starts_at)
);
create index if not exists availability_blocks_span_idx
  on public.availability_blocks (starts_at, ends_at)
  where deleted_at is null;

create trigger availability_blocks_touch before update on public.availability_blocks
  for each row execute function public.touch_updated_at();

alter table public.availability_blocks enable row level security;

create policy availability_blocks_admin on public.availability_blocks
  for all using (public.is_admin()) with check (public.is_admin());

grant select, insert, update on public.availability_blocks to authenticated, service_role;
revoke all on public.availability_blocks from anon;

-- Appointment flags for the upload queue and for booking a time the
-- recommended-slot rules would otherwise hide.
alter table public.appointments
  add column if not exists ready_for_upload boolean not null default false,
  add column if not exists slot_override    boolean not null default false,
  add column if not exists override_note    text;

create index if not exists appointments_ready_idx
  on public.appointments (ready_for_upload)
  where ready_for_upload;
