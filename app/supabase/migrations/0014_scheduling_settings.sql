-- P2 / Contract G: extend the existing services catalog and add scheduling
-- settings. Do not invent prices (existing base_price_cents stays as-is,
-- typically 0 until Jackie fills them in). No DROP / DELETE / TRUNCATE.

-- Prep time added to a service's duration when recommending booking slots.
alter table public.services
  add column if not exists prep_buffer_minutes integer not null default 0
    check (prep_buffer_minutes >= 0 and prep_buffer_minutes <= 24 * 60);

-- Currency for base_price_cents, so the invoice module can read cents + currency.
alter table public.services
  add column if not exists currency text not null default 'usd';

comment on column public.services.prep_buffer_minutes is
  'Minutes of prep added to base_minutes (or the job estimate) for booking slot length.';
comment on column public.services.currency is
  'ISO 4217 currency code for base_price_cents. Default usd.';

-- Single-row business hours, days off, gap between jobs, and travel radius.
-- Seeded to the previous hardcoded default: Mon-Sat 9:00-17:00 ET, Sunday closed,
-- 30-minute starts, 30-minute buffer between jobs. Radius starts unset.
create table if not exists public.scheduling_settings (
  id                     integer primary key default 1 check (id = 1),
  timezone               text not null default 'America/New_York',
  hours                  jsonb not null default '{
    "0": null,
    "1": {"open": "09:00", "close": "17:00"},
    "2": {"open": "09:00", "close": "17:00"},
    "3": {"open": "09:00", "close": "17:00"},
    "4": {"open": "09:00", "close": "17:00"},
    "5": {"open": "09:00", "close": "17:00"},
    "6": {"open": "09:00", "close": "17:00"}
  }'::jsonb,
  days_off               jsonb not null default '[]'::jsonb,
  buffer_minutes         integer not null default 30
    check (buffer_minutes >= 0 and buffer_minutes <= 24 * 60),
  slot_interval_minutes  integer not null default 30
    check (slot_interval_minutes >= 5 and slot_interval_minutes <= 240),
  max_travel_miles       numeric(8, 2),
  updated_at             timestamptz not null default now()
);

comment on table public.scheduling_settings is
  'Single row (id=1). Business hours, days off, gap between jobs, slot interval, travel radius.';
comment on column public.scheduling_settings.hours is
  'Map of weekday 0=Sunday .. 6=Saturday to {open, close} as HH:MM, or null if closed.';
comment on column public.scheduling_settings.days_off is
  'Array of {start, end} dates (YYYY-MM-DD, inclusive). A single day uses start = end.';
comment on column public.scheduling_settings.buffer_minutes is
  'Minutes kept free after each scheduled or completed appointment before the next job may start.';
comment on column public.scheduling_settings.max_travel_miles is
  'Optional warning threshold from the mileage home address. Null means no warning. Never a hard booking block.';

insert into public.scheduling_settings (id)
values (1)
on conflict (id) do nothing;

create trigger scheduling_settings_touch
  before update on public.scheduling_settings
  for each row execute function public.touch_updated_at();

alter table public.scheduling_settings enable row level security;

create policy scheduling_settings_admin on public.scheduling_settings
  for all using (public.is_admin()) with check (public.is_admin());

grant select, insert, update on public.scheduling_settings to authenticated, service_role;
revoke all on public.scheduling_settings from anon;
