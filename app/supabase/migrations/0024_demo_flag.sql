-- Flag for dashboard sample rows. Demo data is labeled in the UI and is
-- safe to delete with the cleanup SQL in docs/HANDOFFS.md.
-- Even-numbered Peter migration (0023 was reserved in the request as an
-- example; 0024 is the next unused even file).

alter table public.customers          add column if not exists is_demo boolean not null default false;
alter table public.projects           add column if not exists is_demo boolean not null default false;
alter table public.appointments       add column if not exists is_demo boolean not null default false;
alter table public.galleries          add column if not exists is_demo boolean not null default false;
alter table public.invoices           add column if not exists is_demo boolean not null default false;
alter table public.mileage_trips      add column if not exists is_demo boolean not null default false;
alter table public.intake_submissions add column if not exists is_demo boolean not null default false;
alter table public.availability_blocks add column if not exists is_demo boolean not null default false;

create index if not exists customers_is_demo_idx on public.customers (is_demo) where is_demo;
create index if not exists appointments_is_demo_idx on public.appointments (is_demo) where is_demo;

comment on column public.customers.is_demo is 'Sample dashboard row. Never email; skip Google calendar sync. Safe to delete.';
