-- Sample (DEMO) rows for Javier's dashboard visualization.
-- Safe to re-run: uses fixed UUIDs and ON CONFLICT DO NOTHING.
-- Cleanup: see docs/HANDOFFS.md "Removing DEMO sample data".
-- Never emails anyone. Appointments are is_demo and local_only (not pushed to Google).
-- Do not run this against real customer rows.

-- Service IDs (existing catalog; prices left unchanged):
-- Real Estate   7dec693d-7d70-4b5f-94e6-9e20ab2ca34f
-- Engagement    95cda1bf-ae4f-4e1b-b81a-4f0018bf4700
-- Studio        e6247482-7553-492d-9822-8b941c2eacb6

insert into public.customers (id, full_name, email, phone, notes, is_demo)
values
  ('a1111111-1111-4111-8111-111111111111', 'DEMO – Sarah Miller', null, '508-555-0101',
   'DEMO sample record — safe to delete. Fictional client for dashboard visualization.', true),
  ('a2222222-2222-4222-8222-222222222222', 'DEMO – James Patel', null, '401-555-0144',
   'DEMO sample record — safe to delete. Fictional client for dashboard visualization.', true),
  ('a3333333-3333-4333-8333-333333333333', 'DEMO – Maria Costa', null, '401-555-0172',
   'DEMO sample record — safe to delete. Fictional client for dashboard visualization.', true)
on conflict (id) do nothing;

insert into public.customer_addresses (id, customer_id, address)
values
  ('aa111111-1111-4111-8111-111111111111', 'a1111111-1111-4111-8111-111111111111', '45 Hope St, Fall River, MA'),
  ('aa111111-1111-4111-8111-111111111112', 'a1111111-1111-4111-8111-111111111111', '12 Elm St, Fall River, MA'),
  ('aa222222-2222-4222-8222-222222222221', 'a2222222-2222-4222-8222-222222222222', 'Bannister''s Wharf, Newport, RI'),
  ('aa333333-3333-4333-8333-333333333331', 'a3333333-3333-4333-8333-333333333333', 'Providence, RI')
on conflict (id) do nothing;

insert into public.projects (id, customer_id, title, property_address, status, service_id, ready_for_upload, is_demo)
values
  ('b1111111-1111-4111-8111-111111111111', 'a1111111-1111-4111-8111-111111111111',
   'DEMO · Real Estate · 45 Hope St, Fall River', '45 Hope St, Fall River, MA', 'uploaded',
   '7dec693d-7d70-4b5f-94e6-9e20ab2ca34f', false, true),
  ('b1111111-1111-4111-8111-111111111112', 'a1111111-1111-4111-8111-111111111111',
   'DEMO · Real Estate · 88 County St, Fall River', '88 County St, Fall River, MA', 'shot',
   '7dec693d-7d70-4b5f-94e6-9e20ab2ca34f', true, true),
  ('b1111111-1111-4111-8111-111111111113', 'a1111111-1111-4111-8111-111111111111',
   'DEMO · Real Estate · 12 Elm St, Fall River', '12 Elm St, Fall River, MA', 'booked',
   '7dec693d-7d70-4b5f-94e6-9e20ab2ca34f', false, true),
  ('b2222222-2222-4222-8222-222222222221', 'a2222222-2222-4222-8222-222222222222',
   'DEMO · Engagement · Bannister''s Wharf, Newport', 'Bannister''s Wharf, Newport, RI', 'booked',
   '95cda1bf-ae4f-4e1b-b81a-4f0018bf4700', false, true),
  ('b2222222-2222-4222-8222-222222222222', 'a2222222-2222-4222-8222-222222222222',
   'DEMO · Engagement · Ocean Drive, Newport', 'Ocean Drive, Newport, RI', 'booked',
   '95cda1bf-ae4f-4e1b-b81a-4f0018bf4700', false, true),
  ('b3333333-3333-4333-8333-333333333331', 'a3333333-3333-4333-8333-333333333333',
   'DEMO · Studio Session · Providence', 'Providence, RI', 'booked',
   'e6247482-7553-492d-9822-8b941c2eacb6', false, true)
on conflict (id) do nothing;

-- Times are Eastern (EST, UTC-5). Chosen to avoid the Google showcase events
-- on Dec 3, 4, 7 and 9. email_status is null; sync_state is local_only; source is admin.
insert into public.appointments (
  id, title, service_name, service_id, customer_id, project_id,
  starts_at, ends_at, all_day, address, notes, status, source,
  sync_state, email_status, ready_for_upload, completed_at, is_demo
)
values
  ('c1111111-1111-4111-8111-111111111111',
   'DEMO · Real Estate – 45 Hope St, Fall River', 'Real Estate', '7dec693d-7d70-4b5f-94e6-9e20ab2ca34f',
   'a1111111-1111-4111-8111-111111111111', 'b1111111-1111-4111-8111-111111111111',
   '2026-11-30 15:00:00+00', '2026-11-30 16:00:00+00', false, '45 Hope St, Fall River, MA',
   'DEMO sample record — safe to delete.', 'completed', 'admin', 'local_only', null, false,
   '2026-11-30 16:05:00+00', true),
  ('c1111111-1111-4111-8111-111111111112',
   'DEMO · Real Estate – 88 County St, Fall River', 'Real Estate', '7dec693d-7d70-4b5f-94e6-9e20ab2ca34f',
   'a1111111-1111-4111-8111-111111111111', 'b1111111-1111-4111-8111-111111111112',
   '2026-12-01 16:00:00+00', '2026-12-01 17:00:00+00', false, '88 County St, Fall River, MA',
   'DEMO sample record — safe to delete. Marked complete so it appears in Ready for upload.',
   'completed', 'admin', 'local_only', null, true, '2026-12-01 17:10:00+00', true),
  ('c1111111-1111-4111-8111-111111111113',
   'DEMO · Real Estate – 12 Elm St, Fall River', 'Real Estate', '7dec693d-7d70-4b5f-94e6-9e20ab2ca34f',
   'a1111111-1111-4111-8111-111111111111', 'b1111111-1111-4111-8111-111111111113',
   '2026-12-14 15:00:00+00', '2026-12-14 16:00:00+00', false, '12 Elm St, Fall River, MA',
   'DEMO sample record — safe to delete.', 'scheduled', 'admin', 'local_only', null, false, null, true),
  ('c2222222-2222-4222-8222-222222222221',
   'DEMO · Engagement – Bannister''s Wharf, Newport', 'Engagement', '95cda1bf-ae4f-4e1b-b81a-4f0018bf4700',
   'a2222222-2222-4222-8222-222222222222', 'b2222222-2222-4222-8222-222222222221',
   '2026-12-16 15:00:00+00', '2026-12-16 16:30:00+00', false, 'Bannister''s Wharf, Newport, RI',
   'DEMO sample record — safe to delete.', 'scheduled', 'admin', 'local_only', null, false, null, true),
  ('c2222222-2222-4222-8222-222222222222',
   'DEMO · Engagement – Ocean Drive, Newport', 'Engagement', '95cda1bf-ae4f-4e1b-b81a-4f0018bf4700',
   'a2222222-2222-4222-8222-222222222222', 'b2222222-2222-4222-8222-222222222222',
   '2026-12-28 16:00:00+00', '2026-12-28 17:30:00+00', false, 'Ocean Drive, Newport, RI',
   'DEMO sample record — safe to delete.', 'scheduled', 'admin', 'local_only', null, false, null, true),
  ('c3333333-3333-4333-8333-333333333331',
   'DEMO · Studio Session – Providence', 'Studio Session', 'e6247482-7553-492d-9822-8b941c2eacb6',
   'a3333333-3333-4333-8333-333333333333', 'b3333333-3333-4333-8333-333333333331',
   '2026-12-18 18:00:00+00', '2026-12-18 19:00:00+00', false, 'Providence, RI',
   'DEMO sample record — safe to delete.', 'scheduled', 'admin', 'local_only', null, false, null, true),
  ('c3333333-3333-4333-8333-333333333332',
   'DEMO · Studio Session – date request', 'Studio Session', 'e6247482-7553-492d-9822-8b941c2eacb6',
   'a3333333-3333-4333-8333-333333333333', 'b3333333-3333-4333-8333-333333333331',
   '2026-12-11 19:00:00+00', '2026-12-11 20:00:00+00', false, 'Providence, RI',
   'DEMO sample record — safe to delete. A requested booking so the Requests list is not empty.',
   'requested', 'admin', 'local_only', null, false, null, true)
on conflict (id) do nothing;

update public.projects set appointment_id = 'c1111111-1111-4111-8111-111111111111'
  where id = 'b1111111-1111-4111-8111-111111111111' and is_demo;
update public.projects set appointment_id = 'c1111111-1111-4111-8111-111111111112'
  where id = 'b1111111-1111-4111-8111-111111111112' and is_demo;
update public.projects set appointment_id = 'c1111111-1111-4111-8111-111111111113'
  where id = 'b1111111-1111-4111-8111-111111111113' and is_demo;
update public.projects set appointment_id = 'c2222222-2222-4222-8222-222222222221'
  where id = 'b2222222-2222-4222-8222-222222222221' and is_demo;
update public.projects set appointment_id = 'c2222222-2222-4222-8222-222222222222'
  where id = 'b2222222-2222-4222-8222-222222222222' and is_demo;
update public.projects set appointment_id = 'c3333333-3333-4333-8333-333333333331'
  where id = 'b3333333-3333-4333-8333-333333333331' and is_demo;

insert into public.galleries (id, project_id, customer_id, title, delivery_status, access_granted, is_demo)
values
  ('d1111111-1111-4111-8111-111111111111', 'b1111111-1111-4111-8111-111111111111',
   'a1111111-1111-4111-8111-111111111111', 'DEMO · Sarah Miller – 45 Hope St', 'uploaded', false, true),
  ('d2222222-2222-4222-8222-222222222221', 'b2222222-2222-4222-8222-222222222221',
   'a2222222-2222-4222-8222-222222222222', 'DEMO · James Patel – Bannister''s Wharf', 'not_uploaded', false, true)
on conflict (id) do nothing;

insert into public.invoices (id, number, project_id, customer_id, description, amount_cents, currency, status, due_date, sent_at, paid_at, notes, is_demo)
values
  ('e1111111-1111-4111-8111-111111111111', 'INV-D201',
   'b1111111-1111-4111-8111-111111111111', 'a1111111-1111-4111-8111-111111111111',
   'DEMO · Listing photos, 45 Hope St, Fall River', 37500, 'usd', 'paid', '2026-12-15',
   '2026-12-01 15:00:00+00', '2026-12-02 18:00:00+00',
   'DEMO sample record — safe to delete. Paid by check; no Stripe, no email.', true),
  ('e1111111-1111-4111-8111-111111111113', 'INV-D202',
   'b1111111-1111-4111-8111-111111111113', 'a1111111-1111-4111-8111-111111111111',
   'DEMO · Listing photos, 12 Elm St, Fall River', 35000, 'usd', 'sent', '2026-12-28',
   '2026-12-03 15:00:00+00', null,
   'DEMO sample record — safe to delete. Marked sent in the dashboard only; no email was sent.', true),
  ('e2222222-2222-4222-8222-222222222221', 'INV-D203',
   'b2222222-2222-4222-8222-222222222221', 'a2222222-2222-4222-8222-222222222222',
   'DEMO · Engagement session, Bannister''s Wharf', 45000, 'usd', 'draft', '2027-01-15',
   null, null, 'DEMO sample record — safe to delete.', true)
on conflict (id) do nothing;

insert into public.invoice_items (id, invoice_id, description, quantity, unit_amount_cents, sort_order)
values
  ('f1111111-1111-4111-8111-111111111111', 'e1111111-1111-4111-8111-111111111111', 'DEMO · Real Estate photography', 1, 37500, 1),
  ('f1111111-1111-4111-8111-111111111113', 'e1111111-1111-4111-8111-111111111113', 'DEMO · Real Estate photography', 1, 35000, 1),
  ('f2222222-2222-4222-8222-222222222221', 'e2222222-2222-4222-8222-222222222221', 'DEMO · Engagement session', 1, 45000, 1)
on conflict (id) do nothing;

insert into public.payments (id, invoice_id, amount_cents, status, method, note)
values
  ('11111111-1111-4111-8111-111111111191', 'e1111111-1111-4111-8111-111111111111', 37500, 'succeeded', 'check',
   'DEMO sample payment — recorded by check, no Stripe.')
on conflict (id) do nothing;

insert into public.mileage_trips (
  id, trip_date, miles, from_address, to_address, purpose, notes, mode, source, source_ref,
  appointment_title, appointment_start, appointment_end, appointment_address, is_demo
)
values
  ('11111111-1111-4111-8111-1111111111a1', '2026-11-30', 18.4,
   'Fall River, MA', '45 Hope St, Fall River, MA', 'Real estate shoot',
   'DEMO sample record — safe to delete.', 'auto', 'appointment', 'c1111111-1111-4111-8111-111111111111',
   'DEMO · Real Estate – 45 Hope St, Fall River', '2026-11-30 15:00:00+00', '2026-11-30 16:00:00+00',
   '45 Hope St, Fall River, MA', true),
  ('11111111-1111-4111-8111-1111111111a2', '2026-03-10', 12.5,
   'Fall River, MA', 'Dartmouth, MA', 'Equipment / supplies',
   'DEMO sample record — safe to delete. (2026 IRS rate 72.5¢ through June 30.)', 'manual', 'manual', null,
   null, null, null, null, true),
  ('11111111-1111-4111-8111-1111111111a3', '2026-07-15', 22.0,
   'Fall River, MA', 'Newport, RI', 'Client meeting',
   'DEMO sample record — safe to delete. (2026 IRS rate 76¢ from July 1.)', 'manual', 'manual', null,
   null, null, null, null, true),
  ('11111111-1111-4111-8111-1111111111a4', '2026-12-02', 8.2,
   'Fall River, MA', 'Somerset, MA', 'Scouting',
   'DEMO sample record — safe to delete.', 'manual', 'manual', null,
   null, null, null, null, true)
on conflict (id) do nothing;

insert into public.intake_submissions (id, service_id, customer_id, project_id, answers, estimated_minutes, status, email_status, is_demo)
values
  ('43333333-3333-4333-8333-333333333331', 'e6247482-7553-492d-9822-8b941c2eacb6',
   'a3333333-3333-4333-8333-333333333333', 'b3333333-3333-4333-8333-333333333331',
   jsonb_build_object(
     'name', 'DEMO – Maria Costa',
     'email', '',
     'phone', '401-555-0172',
     'address', 'Providence, RI',
     'services', jsonb_build_array('Studio Session'),
     'preferred_dates', 'Week of Dec 14 or Dec 18',
     'event_date', '2026-12-18'
   ),
   60, 'reviewed', null, true),
  ('44444444-4444-4444-8444-444444444441', '13eb91f6-90fa-4087-b624-7211f05b84e6',
   null, null,
   jsonb_build_object(
     'name', 'DEMO – Olivia Grant',
     'partner_name', 'Alex Grant',
     'email', '',
     'phone', '',
     'address', 'New Bedford, MA',
     'services', jsonb_build_array('Wedding Photos'),
     'guest_count', 80,
     'event_date', '2027-06-12',
     'preferred_dates', 'June 12, 2027'
   ),
   480, 'new', null, true)
on conflict (id) do nothing;

insert into public.availability_blocks (id, title, starts_at, ends_at, all_day, notes, is_demo)
values
  ('17000000-0000-4000-8000-000000000017', 'DEMO · Personal time',
   '2026-12-17 14:00:00+00', '2026-12-17 22:00:00+00', false,
   'DEMO sample record — safe to delete. Thursday Dec 17, 9:00 AM–5:00 PM Eastern.', true)
on conflict (id) do nothing;
