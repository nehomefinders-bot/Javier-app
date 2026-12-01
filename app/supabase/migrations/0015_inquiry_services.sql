-- =====================================================================
-- Aileen: services to match Javier's "Check your date" inquiry form.
-- Adds a 'wedding' category, sets up the 7 services on the form, and
-- hides the earlier starter services (kept, not deleted).
-- Times are starting points for Javier to adjust in Settings.
-- =====================================================================

alter table public.services drop constraint if exists services_category_check;
alter table public.services add constraint services_category_check
  check (category in ('wedding', 'real_estate', 'portrait', 'event', 'commercial', 'other'));

alter table public.service_addons drop constraint if exists service_addons_category_check;
alter table public.service_addons add constraint service_addons_category_check
  check (category in ('wedding', 'real_estate', 'portrait', 'event', 'commercial', 'other'));

-- Real estate keeps its size rules; renamed to match the form
update public.services
   set name = 'Real Estate', sort_order = 6, active = true
 where name = 'Real Estate Photography';

-- Hide starter services that aren't on the inquiry form
update public.services
   set active = false
 where name in ('Real Estate Photo + Video', 'Portrait Session', 'Headshots', 'Event Coverage');

insert into public.services (name, description, category, sort_order, base_minutes, uses_property_details)
select v.name, v.description, v.category, v.sort_order, v.base_minutes, false
from (values
  ('Wedding Photos',   'Full wedding day photography',    'wedding',    1, 480),
  ('Wedding Film',     'Wedding day film / video',        'wedding',    2, 480),
  ('Elopement',        'Intimate ceremony coverage',      'wedding',    3, 180),
  ('Engagement',       'Engagement session',              'portrait',   4, 90),
  ('Studio Session',   'Portraits in the studio',         'portrait',   5, 60),
  ('Commercial Video', 'Brand and commercial video',      'commercial', 7, 240)
) as v(name, description, category, sort_order, base_minutes)
where not exists (select 1 from public.services s where s.name = v.name);
