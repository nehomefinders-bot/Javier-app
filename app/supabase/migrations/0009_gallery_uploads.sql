-- =====================================================================
-- Aileen: A5 Galleries and photo uploads.
-- Photos are uploaded straight from the browser to the private "photos"
-- bucket with one-time signed upload URLs. A photo row starts as 'pending'
-- and becomes 'uploaded' once the server has checked the file and made a
-- thumbnail. Customers only ever see 'uploaded' photos.
-- =====================================================================

alter table public.photos
  add column if not exists status      text not null default 'pending'
    check (status in ('pending', 'uploaded', 'failed')),
  add column if not exists width       int,
  add column if not exists height      int,
  add column if not exists uploaded_at timestamptz;

create index if not exists photos_gallery_status_idx on public.photos (gallery_id, status);

-- Customers: only finished uploads in their own, accessible galleries
drop policy if exists photos_self_read on public.photos;
create policy photos_self_read on public.photos
  for select using (
    status = 'uploaded'
    and exists (
      select 1 from public.galleries g
      where g.id = photos.gallery_id
        and g.customer_id = public.my_customer_id()
        and g.access_granted
    )
  );

-- Photo counts per gallery, for lists
create or replace view public.gallery_stats
with (security_invoker = true) as
select
  g.id as gallery_id,
  count(p.id) filter (where p.status = 'uploaded')::int as photo_count,
  count(p.id) filter (where p.status = 'uploaded' and p.is_sample)::int as sample_count,
  coalesce(sum(p.size_bytes) filter (where p.status = 'uploaded'), 0)::bigint as total_bytes,
  max(p.uploaded_at) as last_upload_at
from public.galleries g
left join public.photos p on p.gallery_id = g.id
group by g.id;

grant select on public.gallery_stats to authenticated, service_role;
revoke all on public.gallery_stats from anon;

-- Photos bucket: 50 MB per file (Supabase free-plan maximum) and image
-- types only. Previews/thumbnails are JPEG.
update storage.buckets
   set file_size_limit = 52428800,
       allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/tiff']
 where id = 'photos';
