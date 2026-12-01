-- =====================================================================
-- Peter (P5/P6): appointments + Google Calendar sync.
-- Create-only. Booking/inquiry requests, admin-created appointments and
-- events imported from the connected Google Calendar all live here.
-- TEMP: the connected calendar is New England Home Finders' Google
-- account until Javier's own account is connected (env GOOGLE_CALENDAR_ID).
-- =====================================================================

create table if not exists public.appointments (
  id                 uuid primary key default gen_random_uuid(),
  title              text not null,
  service_name       text,
  service_id         uuid references public.services(id) on delete set null,
  customer_id        uuid references public.customers(id) on delete set null,
  project_id         uuid references public.projects(id) on delete set null,
  starts_at          timestamptz not null,
  ends_at            timestamptz not null,
  all_day            boolean not null default false,
  address            text,
  notes              text,
  -- requested: from the inquiry form, not confirmed yet
  -- scheduled: confirmed / on the calendar
  -- completed: shoot done (mileage + upload queue)
  -- cancelled: kept for history, never deleted
  status             text not null default 'scheduled'
                     check (status in ('requested', 'scheduled', 'completed', 'cancelled')),
  source             text not null default 'admin'
                     check (source in ('admin', 'intake', 'booking', 'google')),
  intake_submission_id uuid references public.intake_submissions(id) on delete set null,
  -- Google Calendar link
  google_calendar_id text,
  google_event_id    text,
  google_etag        text,
  google_updated_at  timestamptz,
  google_html_link   text,
  sync_state         text not null default 'pending'
                     check (sync_state in ('pending', 'synced', 'error', 'local_only')),
  sync_error         text,
  synced_at          timestamptz,
  completed_at       timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  check (ends_at >= starts_at)
);

create unique index if not exists appointments_google_event_key
  on public.appointments (google_calendar_id, google_event_id) where google_event_id is not null;
create index if not exists appointments_starts_idx on public.appointments (starts_at);
create index if not exists appointments_status_idx on public.appointments (status);

create trigger appointments_touch before update on public.appointments
  for each row execute function public.touch_updated_at();

-- One row: last calendar sync result (shown on the Appointments page)
create table if not exists public.calendar_sync_state (
  id              smallint primary key default 1 check (id = 1),
  last_synced_at  timestamptz,
  last_summary    jsonb,
  updated_at      timestamptz not null default now()
);
insert into public.calendar_sync_state (id) values (1) on conflict (id) do nothing;

alter table public.appointments enable row level security;
alter table public.calendar_sync_state enable row level security;

create policy appointments_admin on public.appointments
  for all using (public.is_admin()) with check (public.is_admin());
-- Customers can see their own appointments (portal / profile history)
create policy appointments_own on public.appointments
  for select using (customer_id is not null and customer_id = public.my_customer_id());
create policy calendar_sync_admin on public.calendar_sync_state
  for all using (public.is_admin()) with check (public.is_admin());

grant select, insert, update on public.appointments, public.calendar_sync_state to authenticated, service_role;
revoke all on public.appointments, public.calendar_sync_state from anon;

-- Handoff: projects.appointment_id -> appointments
alter table public.projects
  add constraint projects_appointment_fk foreign key (appointment_id)
  references public.appointments(id) on delete set null not valid;
