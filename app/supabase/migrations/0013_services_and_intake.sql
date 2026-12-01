-- =====================================================================
-- Aileen: Services, job-time rules and the client intake form.
--
-- services is the one list of what the business offers. Peter's booking
-- calendar (P2/P3) uses the same table: estimated job time comes from
-- these rules, and price feeds invoices (handoff 4).
-- =====================================================================

create table public.services (
  id                          uuid primary key default gen_random_uuid(),
  name                        text not null,
  description                 text,
  category                    text not null default 'other'
                                check (category in ('real_estate', 'portrait', 'event', 'commercial', 'other')),
  active                      boolean not null default true,
  sort_order                  int not null default 0,
  -- Price (for invoices / estimates)
  base_price_cents            int not null default 0 check (base_price_cents >= 0),
  -- Time on site
  base_minutes                int not null default 60 check (base_minutes >= 0),
  uses_property_details       boolean not null default false,  -- ask sq ft / beds / baths
  sqft_included               int not null default 0 check (sqft_included >= 0),
  minutes_per_extra_1000_sqft int not null default 0 check (minutes_per_extra_1000_sqft >= 0),
  minutes_per_bedroom         int not null default 0 check (minutes_per_bedroom >= 0),
  minutes_per_bathroom        int not null default 0 check (minutes_per_bathroom >= 0),
  created_at                  timestamptz not null default now(),
  updated_at                  timestamptz not null default now()
);

create table public.service_addons (
  id           uuid primary key default gen_random_uuid(),
  name         text not null,
  description  text,
  minutes      int not null default 0 check (minutes >= 0),
  price_cents  int not null default 0 check (price_cents >= 0),
  -- null = offered with every service; otherwise only for that category
  category     text check (category in ('real_estate', 'portrait', 'event', 'commercial', 'other')),
  active       boolean not null default true,
  sort_order   int not null default 0,
  created_at   timestamptz not null default now()
);

create trigger services_touch before update on public.services
  for each row execute function public.touch_updated_at();

-- Projects remember what the client asked for and the time estimate
alter table public.projects
  add column if not exists estimated_minutes int,
  add column if not exists property_details jsonb,
  add column if not exists source text not null default 'admin'
    check (source in ('admin', 'intake', 'booking'));

alter table public.projects
  add constraint projects_service_fk foreign key (service_id) references public.services(id) on delete set null;

-- Every intake form submission (kept even if the client/project is edited later)
create table public.intake_submissions (
  id                 uuid primary key default gen_random_uuid(),
  service_id         uuid references public.services(id) on delete set null,
  customer_id        uuid references public.customers(id) on delete set null,
  project_id         uuid references public.projects(id) on delete set null,
  answers            jsonb not null,
  estimated_minutes  int,
  status             text not null default 'new' check (status in ('new', 'reviewed', 'archived')),
  ip_hash            text,
  created_at         timestamptz not null default now()
);
create index intake_submissions_created_idx on public.intake_submissions (created_at desc);
create index intake_submissions_ip_idx on public.intake_submissions (ip_hash, created_at);

-- RLS: the public form reads/writes through the server (service role);
-- signed-in users can read active services; only admin changes anything.
alter table public.services           enable row level security;
alter table public.service_addons     enable row level security;
alter table public.intake_submissions enable row level security;

create policy services_read on public.services for select to authenticated using (active or public.is_admin());
create policy services_admin on public.services for all using (public.is_admin()) with check (public.is_admin());
create policy addons_read on public.service_addons for select to authenticated using (active or public.is_admin());
create policy addons_admin on public.service_addons for all using (public.is_admin()) with check (public.is_admin());
create policy intake_admin on public.intake_submissions for all using (public.is_admin()) with check (public.is_admin());

grant select, insert, update, delete on public.services, public.service_addons, public.intake_submissions
  to authenticated, service_role;
revoke all on public.services, public.service_addons, public.intake_submissions from anon;

-- Starting services and add-ons. Times and prices are placeholders for the
-- photographer to adjust in Settings > Services.
insert into public.services
  (name, description, category, sort_order, base_minutes, uses_property_details,
   sqft_included, minutes_per_extra_1000_sqft, minutes_per_bedroom, minutes_per_bathroom)
values
  ('Real Estate Photography', 'Interior and exterior listing photos', 'real_estate', 1, 60, true, 1500, 15, 5, 5),
  ('Real Estate Photo + Video', 'Listing photos plus a walkthrough video', 'real_estate', 2, 105, true, 1500, 25, 8, 8),
  ('Portrait Session', 'Individual, couple or family portraits', 'portrait', 3, 60, false, 0, 0, 0, 0),
  ('Headshots', 'Professional headshots', 'portrait', 4, 30, false, 0, 0, 0, 0),
  ('Event Coverage', 'Events, parties and open houses', 'event', 5, 120, false, 0, 0, 0, 0);

insert into public.service_addons (name, description, minutes, category, sort_order) values
  ('Drone / aerial photos', 'Aerial shots of the property and area', 30, 'real_estate', 1),
  ('Twilight exterior', 'Dusk exterior photos', 45, 'real_estate', 2),
  ('3D virtual tour', 'Walkthrough tour scan', 45, 'real_estate', 3),
  ('Floor plan', '2D floor plan', 20, 'real_estate', 4),
  ('Extra hour', 'Additional hour of coverage', 60, null, 5);
