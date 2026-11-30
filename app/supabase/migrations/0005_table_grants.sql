-- Aileen: this Supabase project does not auto-grant table privileges to
-- API roles. Signed-in users get table access, and RLS policies decide
-- which rows. anon (signed out) gets nothing.
grant usage on schema public to authenticated, service_role;

grant select, insert, update, delete on
  public.customers, public.customer_addresses, public.profiles, public.projects,
  public.galleries, public.photos, public.gallery_access_log,
  public.invoices, public.payments
to authenticated, service_role;

grant select on public.invoice_balances to authenticated, service_role;
grant usage, select on sequence public.invoice_number_seq to authenticated, service_role;

revoke all on
  public.customers, public.customer_addresses, public.profiles, public.projects,
  public.galleries, public.photos, public.gallery_access_log,
  public.invoices, public.payments, public.invoice_balances
from anon;
