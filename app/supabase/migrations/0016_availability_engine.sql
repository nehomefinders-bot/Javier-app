-- P3 / Contract D: availability engine.
-- Default travel minutes (used when an address is missing or cannot be
-- geocoded) plus a race-safe overlap guard on appointments.
-- No DROP / DELETE / TRUNCATE. Travel routes reuse mileage_route_cache
-- and mileage_geocode_cache from 0004.

alter table public.scheduling_settings
  add column if not exists default_travel_minutes integer not null default 30
    check (default_travel_minutes >= 0 and default_travel_minutes <= 24 * 60);

comment on column public.scheduling_settings.default_travel_minutes is
  'Fallback travel time in minutes when a job address is missing or cannot be geocoded. Gap between jobs is max(buffer_minutes, travel) — never the sum.';

-- Advisory lock + overlap check on every insert/update. Requested and
-- cancelled rows do not take a slot. Google Calendar imports may already
-- overlap in the feed and are allowed in so they still block new bookings.
-- An explicit appointments.slot_override may double-book; recommended-hours
-- and travel-time rules are still bypassed only with that same flag, but
-- two customers cannot silently take the same slot.
create or replace function public.appointments_prevent_overlap()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if NEW.status is distinct from 'scheduled' and NEW.status is distinct from 'completed' then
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
      and a.status in ('scheduled', 'completed')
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
  'Race-safe overlap guard for scheduled/completed appointments. slot_override may double-book; Google imports are not rejected on insert.';

create trigger appointments_prevent_overlap
  before insert or update of starts_at, ends_at, status, all_day, slot_override, source
  on public.appointments
  for each row
  execute function public.appointments_prevent_overlap();

grant execute on function public.appointments_prevent_overlap() to authenticated, service_role;
