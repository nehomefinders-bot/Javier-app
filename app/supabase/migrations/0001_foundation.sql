-- =====================================================================
-- Javier Rosa Photography app: foundation schema (Aileen's tables)
-- Owner: Aileen (Business and Finance). Peter adds his own migration
-- (0002_booking.sql) for Service, Appointment, Availability Rule,
-- Blocked Time, Calendar Connection and Trip.
--
-- Columns that point at Peter's tables (service_id, appointment_id) are
-- plain uuids for now. Peter adds the foreign keys in his migration once
-- his tables exist.
-- =====================================================================

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------
create type public.user_role as enum ('admin', 'customer');

create type public.project_status as enum (
  'booked', 'shot', 'uploaded', 'invoiced', 'paid', 'delivered'
);

create type public.delivery_status as enum (
  'not_uploaded', 'uploaded', 'locked', 'released', 'downloaded'
);

create type public.invoice_status as enum (
  'draft', 'sent', 'partially_paid', 'paid', 'void'
);

create type public.payment_status as enum (
  'pending', 'succeeded', 'failed', 'refunded'
);

-- ---------------------------------------------------------------------
-- Customers
-- ---------------------------------------------------------------------
create table public.customers (
  id          uuid primary key default gen_random_uuid(),
  full_name   text not null,
  email       text not null unique check (email = lower(email)),  -- stored lowercase
  phone       text,
  notes       text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index customers_phone_idx on public.customers (phone);
create index customers_name_idx on public.customers (lower(full_name));

-- Property / project addresses a customer has used
create table public.customer_addresses (
  id           uuid primary key default gen_random_uuid(),
  customer_id  uuid not null references public.customers(id) on delete cascade,
  address      text not null,
  created_at   timestamptz not null default now(),
  unique (customer_id, address)
);

-- ---------------------------------------------------------------------
-- Profiles: one row per login, links auth user -> role -> customer
-- ---------------------------------------------------------------------
create table public.profiles (
  id           uuid primary key references auth.users(id) on delete cascade,
  email        text not null,
  role         public.user_role not null default 'customer',
  customer_id  uuid references public.customers(id) on delete set null,
  created_at   timestamptz not null default now()
);
create index profiles_customer_idx on public.profiles (customer_id);

-- ---------------------------------------------------------------------
-- Projects (assignments). One project = one shoot/job.
-- ---------------------------------------------------------------------
create table public.projects (
  id                uuid primary key default gen_random_uuid(),
  customer_id       uuid not null references public.customers(id) on delete cascade,
  title             text not null,
  property_address  text,
  status            public.project_status not null default 'booked',
  service_id        uuid,   -- FK added by Peter (services)
  appointment_id    uuid,   -- FK added by Peter (appointments)
  ready_for_upload  boolean not null default false, -- set by Peter's "mark complete"
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index projects_customer_idx on public.projects (customer_id);
create index projects_status_idx on public.projects (status);

-- ---------------------------------------------------------------------
-- Galleries and photos
-- ---------------------------------------------------------------------
create table public.galleries (
  id               uuid primary key default gen_random_uuid(),
  project_id       uuid not null unique references public.projects(id) on delete cascade,
  customer_id      uuid not null references public.customers(id) on delete cascade,
  title            text not null,
  delivery_status  public.delivery_status not null default 'not_uploaded',
  access_granted   boolean not null default true,   -- admin can revoke
  released_at      timestamptz,                      -- set on payment or manual release
  released_by      uuid references auth.users(id),   -- null = automatic (payment)
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index galleries_customer_idx on public.galleries (customer_id);

-- Storage layout (private bucket "photos"):
--   {customer_id}/{project_id}/originals/{photo_id}.{ext}
--   {customer_id}/{project_id}/previews/{photo_id}.jpg   (watermarked, Peter's service)
--   {customer_id}/{project_id}/thumbs/{photo_id}.jpg
create table public.photos (
  id             uuid primary key default gen_random_uuid(),
  gallery_id     uuid not null references public.galleries(id) on delete cascade,
  filename       text not null,
  content_type   text,
  size_bytes     bigint,
  original_path  text not null,
  preview_path   text,      -- watermarked copy, written by Peter's watermark service
  thumb_path     text,
  is_sample      boolean not null default false,  -- "invoice sample", watermarked
  sort_order     int not null default 0,
  created_at     timestamptz not null default now()
);
create index photos_gallery_idx on public.photos (gallery_id);

-- Log of manual releases / access changes (Contract C audit trail)
create table public.gallery_access_log (
  id          uuid primary key default gen_random_uuid(),
  gallery_id  uuid not null references public.galleries(id) on delete cascade,
  action      text not null check (action in ('manual_release','auto_release','revoke','grant','relock')),
  actor_id    uuid references auth.users(id),
  note        text,
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Invoices and payments
-- ---------------------------------------------------------------------
create sequence public.invoice_number_seq start 1001;

create table public.invoices (
  id                 uuid primary key default gen_random_uuid(),
  number             text not null unique default ('INV-' || nextval('public.invoice_number_seq')),
  project_id         uuid not null references public.projects(id) on delete cascade,
  customer_id        uuid not null references public.customers(id) on delete cascade,
  description        text,
  amount_cents       int not null check (amount_cents >= 0),
  currency           text not null default 'usd',
  status             public.invoice_status not null default 'draft',
  due_date           date,
  sent_at            timestamptz,
  stripe_checkout_id text,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index invoices_customer_idx on public.invoices (customer_id);
create index invoices_project_idx on public.invoices (project_id);

create table public.payments (
  id                     uuid primary key default gen_random_uuid(),
  invoice_id             uuid not null references public.invoices(id) on delete cascade,
  amount_cents           int not null,
  status                 public.payment_status not null default 'pending',
  stripe_payment_intent  text unique,
  stripe_event_id        text unique,   -- webhook idempotency
  created_at             timestamptz not null default now()
);
create index payments_invoice_idx on public.payments (invoice_id);

-- Balance per invoice (only succeeded payments count)
create view public.invoice_balances
with (security_invoker = true) as
select
  i.id as invoice_id,
  i.project_id,
  i.customer_id,
  i.amount_cents,
  coalesce(sum(p.amount_cents) filter (where p.status = 'succeeded'), 0)::int as paid_cents,
  (i.amount_cents - coalesce(sum(p.amount_cents) filter (where p.status = 'succeeded'), 0))::int as balance_cents
from public.invoices i
left join public.payments p on p.invoice_id = i.id
where i.status <> 'void'
group by i.id;

-- ---------------------------------------------------------------------
-- updated_at triggers
-- ---------------------------------------------------------------------
create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

create trigger customers_touch before update on public.customers
  for each row execute function public.touch_updated_at();
create trigger projects_touch before update on public.projects
  for each row execute function public.touch_updated_at();
create trigger galleries_touch before update on public.galleries
  for each row execute function public.touch_updated_at();
create trigger invoices_touch before update on public.invoices
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------
-- Auth helpers (security definer so RLS policies can call them)
-- ---------------------------------------------------------------------
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

create or replace function public.my_customer_id() returns uuid
language sql stable security definer set search_path = public as $$
  select customer_id from public.profiles where id = auth.uid();
$$;

-- New login -> profile row, linked to a customer with the same email
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, role, customer_id)
  values (
    new.id,
    new.email,
    'customer',
    (select c.id from public.customers c where c.email = lower(new.email) limit 1)
  )
  on conflict (id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- New customer -> link any existing login with the same email
create or replace function public.link_customer_profile() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.profiles
     set customer_id = new.id
   where lower(email) = lower(new.email)
     and customer_id is null
     and role = 'customer';
  return new;
end $$;

create trigger on_customer_created
  after insert on public.customers
  for each row execute function public.link_customer_profile();

-- ---------------------------------------------------------------------
-- Gallery unlock rule (Contract C):
-- unlocked when manually released, OR the project has at least one
-- non-void invoice and every non-void invoice has a zero balance.
-- ---------------------------------------------------------------------
create or replace function public.gallery_is_unlocked(g_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select
    g.released_at is not null
    or (
      exists (select 1 from public.invoice_balances b where b.project_id = g.project_id)
      and not exists (
        select 1 from public.invoice_balances b
        where b.project_id = g.project_id and b.balance_cents > 0
      )
    )
  from public.galleries g
  where g.id = g_id;
$$;

-- ---------------------------------------------------------------------
-- Row-level security
-- Admin: full access. Customer: read-only, own records only.
-- All writes from customers go through server routes using the service
-- role after the central access check (src/lib/access.ts).
-- ---------------------------------------------------------------------
alter table public.customers          enable row level security;
alter table public.customer_addresses enable row level security;
alter table public.profiles           enable row level security;
alter table public.projects           enable row level security;
alter table public.galleries          enable row level security;
alter table public.photos             enable row level security;
alter table public.gallery_access_log enable row level security;
alter table public.invoices           enable row level security;
alter table public.payments           enable row level security;

-- profiles
create policy profiles_self_read on public.profiles
  for select using (id = auth.uid() or public.is_admin());
create policy profiles_admin_write on public.profiles
  for all using (public.is_admin()) with check (public.is_admin());

-- customers
create policy customers_admin_all on public.customers
  for all using (public.is_admin()) with check (public.is_admin());
create policy customers_self_read on public.customers
  for select using (id = public.my_customer_id());

-- customer_addresses
create policy addresses_admin_all on public.customer_addresses
  for all using (public.is_admin()) with check (public.is_admin());
create policy addresses_self_read on public.customer_addresses
  for select using (customer_id = public.my_customer_id());

-- projects
create policy projects_admin_all on public.projects
  for all using (public.is_admin()) with check (public.is_admin());
create policy projects_self_read on public.projects
  for select using (customer_id = public.my_customer_id());

-- galleries
create policy galleries_admin_all on public.galleries
  for all using (public.is_admin()) with check (public.is_admin());
create policy galleries_self_read on public.galleries
  for select using (customer_id = public.my_customer_id() and access_granted);

-- photos: customers can list rows of their own accessible galleries.
-- Rows hold storage paths only; files are private and served through
-- /api/files/[photoId], which applies the payment lock.
create policy photos_admin_all on public.photos
  for all using (public.is_admin()) with check (public.is_admin());
create policy photos_self_read on public.photos
  for select using (
    exists (
      select 1 from public.galleries g
      where g.id = photos.gallery_id
        and g.customer_id = public.my_customer_id()
        and g.access_granted
    )
  );

-- access log: admin only
create policy access_log_admin_all on public.gallery_access_log
  for all using (public.is_admin()) with check (public.is_admin());

-- invoices
create policy invoices_admin_all on public.invoices
  for all using (public.is_admin()) with check (public.is_admin());
create policy invoices_self_read on public.invoices
  for select using (customer_id = public.my_customer_id() and status <> 'draft');

-- payments
create policy payments_admin_all on public.payments
  for all using (public.is_admin()) with check (public.is_admin());
create policy payments_self_read on public.payments
  for select using (
    exists (select 1 from public.invoices i
            where i.id = payments.invoice_id and i.customer_id = public.my_customer_id())
  );

-- ---------------------------------------------------------------------
-- Private storage bucket. No storage.objects policies are created on
-- purpose: nobody can read files directly. The server signs short-lived
-- URLs with the service role after the access check passes.
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('photos', 'photos', false)
on conflict (id) do update set public = false;
