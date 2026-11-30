-- P8: deductions use the IRS standard rate in effect on each trip date
-- (2026: 72.5c Jan-Jun, 76c Jul-Dec; https://www.irs.gov/tax-professionals/standard-mileage-rates).
-- The fixed rate_per_mile is only used when rate_label is not 'IRS standard'.
alter table public.mileage_settings alter column rate_label set default 'IRS standard';
alter table public.mileage_settings alter column rate_per_mile set default 0.76;
-- Move the untouched default row (created by 0004) to the new default.
update public.mileage_settings
   set rate_label = 'IRS standard', rate_per_mile = 0.76
 where id = 1 and rate_label = 'IRS 2026' and rate_per_mile = 0.725;
