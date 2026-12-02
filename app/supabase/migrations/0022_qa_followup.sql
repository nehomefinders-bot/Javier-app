-- JSAB-10 QA follow-up.
-- Online booking window (default 60 days) and optional client email.
-- No DROP / DELETE / TRUNCATE of data.

alter table public.scheduling_settings
  add column if not exists online_booking_window_days integer not null default 60;

comment on column public.scheduling_settings.online_booking_window_days is
  'How many days ahead a customer can pick a date on the public /start form. Default 60. Admin booking is not limited by this.';

-- Allow clients without an email (name is still required). Unique still applies
-- to addresses that are present; multiple NULL emails are allowed.
alter table public.customers
  alter column email drop not null;
