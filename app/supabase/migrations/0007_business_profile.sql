-- =====================================================================
-- Aileen: Settings > Business Profile (like GHL's Business Profile).
-- One row for the business. Used on invoices, invoice emails and the
-- customer portal (A6/A7).
-- =====================================================================

create table public.business_profile (
  id                boolean primary key default true check (id),  -- single row
  -- General information
  friendly_name     text not null default 'Javier Rosa Photography',
  legal_name        text,
  email             text,
  phone             text,
  website           text,
  niche             text,
  currency          text not null default 'USD',
  timezone          text not null default 'America/New_York',
  logo_path         text,   -- path in the public "branding" bucket
  logo_url          text,   -- public URL of the logo (used in emails/invoices)
  -- Physical address
  address_line1     text,
  address_line2     text,
  city              text,
  state             text,
  postal_code       text,
  country           text not null default 'United States',
  -- Authorized representative
  rep_first_name    text,
  rep_last_name     text,
  rep_email         text,
  rep_position      text,
  rep_phone         text,
  updated_at        timestamptz not null default now(),
  updated_by        uuid references auth.users(id)
);

insert into public.business_profile (id) values (true) on conflict (id) do nothing;

create trigger business_profile_touch before update on public.business_profile
  for each row execute function public.touch_updated_at();

alter table public.business_profile enable row level security;

-- Everyone signed in can read it (customers see it on their invoices);
-- only admin can change it.
create policy business_profile_read on public.business_profile
  for select to authenticated using (true);
create policy business_profile_admin_write on public.business_profile
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

grant select, update on public.business_profile to authenticated;
grant select, insert, update, delete on public.business_profile to service_role;
revoke all on public.business_profile from anon;

-- Logo storage. Public on purpose: the logo has to show in invoice emails,
-- which can't use signed links. Only the server (service role, after an
-- admin check) uploads, so no storage.objects write policies are created.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('branding', 'branding', true, 2621440, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do update
  set public = true,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;
