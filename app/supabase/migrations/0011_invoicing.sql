-- =====================================================================
-- Aileen: A6 Invoicing and Stripe payments (full payment only).
-- =====================================================================

-- Line items. invoices.amount_cents is kept equal to the sum of its items.
create table public.invoice_items (
  id                 uuid primary key default gen_random_uuid(),
  invoice_id         uuid not null references public.invoices(id) on delete cascade,
  description        text not null,
  quantity           numeric(10, 2) not null default 1 check (quantity > 0),
  unit_amount_cents  int not null check (unit_amount_cents >= 0),
  sort_order         int not null default 0,
  created_at         timestamptz not null default now()
);
create index invoice_items_invoice_idx on public.invoice_items (invoice_id);

alter table public.invoices
  -- secret for the client's "Pay invoice" link (no login needed to pay)
  add column if not exists pay_token text not null unique default encode(extensions.gen_random_bytes(24), 'hex'),
  add column if not exists notes text,
  add column if not exists paid_at timestamptz,
  add column if not exists voided_at timestamptz,
  add column if not exists stripe_checkout_url text,
  add column if not exists stripe_checkout_expires_at timestamptz;

alter table public.payments
  add column if not exists method text not null default 'stripe'
    check (method in ('stripe', 'cash', 'check', 'bank_transfer', 'other')),
  add column if not exists note text,
  add column if not exists recorded_by uuid references auth.users(id);

-- Keep the invoice total in step with its items
create or replace function public.sync_invoice_total() returns trigger
language plpgsql security definer set search_path = public as $$
declare inv uuid := coalesce(new.invoice_id, old.invoice_id);
begin
  update public.invoices
     set amount_cents = coalesce((
       select round(sum(quantity * unit_amount_cents))::int
         from public.invoice_items where invoice_id = inv), 0)
   where id = inv;
  return null;
end $$;

revoke execute on function public.sync_invoice_total() from public, anon, authenticated;

create trigger invoice_items_total
  after insert or update or delete on public.invoice_items
  for each row execute function public.sync_invoice_total();

-- RLS: admin manages items; customers read items of their own sent invoices
alter table public.invoice_items enable row level security;

create policy invoice_items_admin_all on public.invoice_items
  for all using (public.is_admin()) with check (public.is_admin());
create policy invoice_items_self_read on public.invoice_items
  for select using (
    exists (select 1 from public.invoices i
             where i.id = invoice_items.invoice_id
               and i.customer_id = public.my_customer_id()
               and i.status <> 'draft')
  );

grant select, insert, update, delete on public.invoice_items to authenticated, service_role;
revoke all on public.invoice_items from anon;
