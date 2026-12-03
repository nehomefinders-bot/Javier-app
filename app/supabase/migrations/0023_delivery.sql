-- =====================================================================
-- Aileen (A7): payment-controlled delivery.
-- Download tracking, "photos ready" email bookkeeping, and the extra
-- audit actions. Additive only.
-- =====================================================================

alter table public.galleries
  add column if not exists first_downloaded_at  timestamptz,
  add column if not exists last_downloaded_at   timestamptz,
  add column if not exists download_count       integer not null default 0,
  add column if not exists ready_email_sent_at  timestamptz;

comment on column public.galleries.download_count is
  'Client downloads (single photo or Download all). Admin downloads are not counted.';
comment on column public.galleries.ready_email_sent_at is
  'When the "Your photos are ready" email last went out. Prevents duplicates.';

-- Audit trail: first client download and the ready email are logged too.
alter table public.gallery_access_log drop constraint if exists gallery_access_log_action_check;
alter table public.gallery_access_log add constraint gallery_access_log_action_check
  check (action in ('manual_release', 'auto_release', 'revoke', 'grant', 'relock', 'download', 'ready_email'));

-- Peter's email_log also records the gallery-ready email.
alter table public.email_log drop constraint if exists email_log_kind_check;
alter table public.email_log add constraint email_log_kind_check
  check (kind in ('customer_confirmation', 'admin_notice', 'gallery_ready'));
alter table public.email_log
  add column if not exists gallery_id uuid references public.galleries(id) on delete set null;
