-- P1 / Contracts D+A: public booking form.
-- Notification email (changeable), auto-confirm toggle (default off),
-- email delivery log, and overlap protection for timed online requests.
-- No DROP / DELETE / TRUNCATE.

alter table public.scheduling_settings
  add column if not exists notification_email text not null default 'nehomefinders@gmail.com';

alter table public.scheduling_settings
  add column if not exists auto_confirm_online_bookings boolean not null default false;

comment on column public.scheduling_settings.notification_email is
  'Admin address for new-booking notices. Default nehomefinders@gmail.com; change in Settings > Notifications.';
comment on column public.scheduling_settings.auto_confirm_online_bookings is
  'When true, an online slot booking is created as scheduled (confirmed). Default off: created as requested so Javier can approve first.';

alter table public.appointments
  add column if not exists email_status text;

alter table public.intake_submissions
  add column if not exists email_status text;

comment on column public.appointments.email_status is
  'sent | partial | failed | skipped_no_key. Email failure never blocks the booking.';

create table if not exists public.email_log (
  id              uuid primary key default gen_random_uuid(),
  kind            text not null check (kind in ('customer_confirmation', 'admin_notice')),
  to_email        text not null,
  appointment_id  uuid references public.appointments(id) on delete set null,
  submission_id   uuid references public.intake_submissions(id) on delete set null,
  status          text not null check (status in ('sent', 'failed', 'skipped_no_key')),
  error           text,
  provider        text not null default 'resend',
  created_at      timestamptz not null default now()
);

create index if not exists email_log_created_idx on public.email_log (created_at desc);
create index if not exists email_log_appointment_idx on public.email_log (appointment_id);

comment on table public.email_log is
  'Delivery attempts for booking emails. Failures are recorded here; they never roll back a booking.';

alter table public.email_log enable row level security;

create policy email_log_admin on public.email_log
  for all using (public.is_admin()) with check (public.is_admin());

grant select, insert on public.email_log to authenticated, service_role;
revoke all on public.email_log from anon;

-- Timed "requested" bookings (online slot picks awaiting approval) must
-- block that clock time. All-day inquiry holds still do not.
create or replace function public.appointments_prevent_overlap()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if NEW.status = 'cancelled' then
    return NEW;
  end if;
  -- All-day inquiry holds do not take a clock-time slot.
  if NEW.all_day and NEW.status = 'requested' then
    return NEW;
  end if;
  if NEW.status not in ('scheduled', 'completed', 'requested') then
    return NEW;
  end if;
  if TG_OP = 'INSERT' and NEW.source = 'google' then
    return NEW;
  end if;

  perform pg_advisory_xact_lock(872314905);

  if exists (
    select 1
    from public.appointments a
    where a.id is distinct from NEW.id
      and a.status in ('scheduled', 'completed', 'requested')
      and not (a.all_day and a.status = 'requested')
      and tstzrange(a.starts_at, a.ends_at, '[)') && tstzrange(NEW.starts_at, NEW.ends_at, '[)')
  ) then
    if coalesce(NEW.slot_override, false) then
      return NEW;
    end if;
    raise exception 'APPOINTMENT_OVERLAP'
      using errcode = '23P01',
            hint = 'That time overlaps another appointment.';
  end if;
  return NEW;
end;
$$;

comment on function public.appointments_prevent_overlap() is
  'Race-safe overlap guard. Timed requested/scheduled/completed appointments cannot silently share a slot. All-day inquiry holds are ignored. slot_override may double-book; Google imports are not rejected on insert.';
