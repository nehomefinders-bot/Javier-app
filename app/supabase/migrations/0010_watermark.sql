-- =====================================================================
-- Peter (P7): watermark settings for invoice samples and locked galleries.
-- Create-only. Previews themselves live in the private "photos" bucket
-- at {customer_id}/{project_id}/previews/{photo_id}.jpg (see storagePaths).
-- The original file is never overwritten.
-- =====================================================================

create table if not exists public.watermark_settings (
  id          smallint primary key default 1 check (id = 1),
  -- logo: use the uploaded (or default Javier) logo
  -- text: use the text below
  mode        text not null default 'logo' check (mode in ('logo', 'text')),
  text        text not null default 'Javier Rosa Photography',
  -- Path in the private "photos" bucket. Null = use the built-in default logo.
  logo_path   text,
  opacity     numeric not null default 0.35 check (opacity >= 0.05 and opacity <= 1),
  position    text not null default 'center'
              check (position in ('center', 'top-left', 'top-right', 'bottom-left', 'bottom-right', 'tiled')),
  -- Logo (or text) size as a fraction of the photo's shorter edge.
  scale       numeric not null default 0.40 check (scale >= 0.08 and scale <= 0.9),
  updated_at  timestamptz not null default now()
);
insert into public.watermark_settings (id) values (1) on conflict (id) do nothing;

create trigger watermark_settings_touch before update on public.watermark_settings
  for each row execute function public.touch_updated_at();

-- When the preview was written, and which settings produced it (so
-- regenerate can skip photos that already match the current settings).
alter table public.photos
  add column if not exists watermarked_at  timestamptz,
  add column if not exists watermark_hash  text;

alter table public.watermark_settings enable row level security;

create policy watermark_settings_admin on public.watermark_settings
  for all using (public.is_admin()) with check (public.is_admin());

grant select, insert, update on public.watermark_settings to authenticated, service_role;
revoke all on public.watermark_settings from anon;
