import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { PHOTO_BUCKET, storagePaths } from "@/lib/storage";
import { applyWatermark, loadDefaultLogo } from "./apply";
import { getWatermarkSettings, settingsHash } from "./settings";
import type { WatermarkSettings } from "./types";

/**
 * P7 watermark service. Reads the original with the service role, writes a
 * lower-resolution watermarked JPEG to storagePaths.preview(...), and sets
 * photos.preview_path. The original file is never overwritten or deleted.
 */

export interface GenerateResult {
  photo_id: string;
  ok: boolean;
  skipped?: boolean;
  error?: string;
}

async function loadLogo(settings: WatermarkSettings): Promise<Buffer | null> {
  if (settings.mode !== "logo") return loadDefaultLogo();
  if (!settings.logo_path) return loadDefaultLogo();
  const db = createAdminClient();
  const { data, error } = await db.storage.from(PHOTO_BUCKET).download(settings.logo_path);
  if (error || !data) return loadDefaultLogo();
  return Buffer.from(await data.arrayBuffer());
}

export async function generatePreviewForPhoto(
  photoId: string,
  opts: { force?: boolean; settings?: WatermarkSettings; logo?: Buffer | null } = {},
): Promise<GenerateResult> {
  const db = createAdminClient();
  const settings = opts.settings ?? (await getWatermarkSettings());
  const hash = settingsHash(settings);
  const { data: photo } = await db
    .from("photos")
    .select("id, original_path, preview_path, watermark_hash, status, galleries!inner(project_id, customer_id)")
    .eq("id", photoId)
    .maybeSingle<{
      id: string;
      original_path: string;
      preview_path: string | null;
      watermark_hash: string | null;
      status: string;
      galleries: { project_id: string; customer_id: string };
    }>();
  if (!photo || photo.status !== "uploaded") return { photo_id: photoId, ok: false, error: "Photo not found" };
  if (!opts.force && photo.preview_path && photo.watermark_hash === hash) {
    return { photo_id: photoId, ok: true, skipped: true };
  }

  const { data: blob, error: dlErr } = await db.storage.from(PHOTO_BUCKET).download(photo.original_path);
  if (dlErr || !blob) return { photo_id: photoId, ok: false, error: "Could not read the original photo" };

  try {
    const logo = opts.logo ?? (await loadLogo(settings));
    const preview = await applyWatermark(Buffer.from(await blob.arrayBuffer()), settings, logo);
    const path = storagePaths.preview(photo.galleries.customer_id, photo.galleries.project_id, photo.id);
    const { error: upErr } = await db.storage
      .from(PHOTO_BUCKET)
      .upload(path, preview, { contentType: "image/jpeg", upsert: true });
    if (upErr) return { photo_id: photoId, ok: false, error: "Could not save the watermarked preview" };
    const { error } = await db
      .from("photos")
      .update({ preview_path: path, watermarked_at: new Date().toISOString(), watermark_hash: hash })
      .eq("id", photo.id);
    if (error) return { photo_id: photoId, ok: false, error: "Preview saved, but the photo record could not be updated" };
    return { photo_id: photoId, ok: true };
  } catch (e) {
    return { photo_id: photoId, ok: false, error: (e as Error).message || "Watermark failed" };
  }
}

export async function generatePreviewsForGallery(
  galleryId: string,
  opts: { force?: boolean; limit?: number } = {},
): Promise<{ processed: number; skipped: number; failed: number; remaining: number; errors: string[] }> {
  const db = createAdminClient();
  const settings = await getWatermarkSettings();
  const logo = await loadLogo(settings);
  const hash = settingsHash(settings);
  const limit = Math.min(Math.max(opts.limit ?? 25, 1), 40);
  let q = db
    .from("photos")
    .select("id")
    .eq("gallery_id", galleryId)
    .eq("status", "uploaded")
    .order("sort_order")
    .limit(limit + 1);
  if (!opts.force) q = q.or(`preview_path.is.null,watermark_hash.is.null,watermark_hash.neq.${hash}`);
  const { data } = await q;
  const batch = (data ?? []).slice(0, limit);
  const remaining = Math.max(0, (data ?? []).length - batch.length);
  const summary = { processed: 0, skipped: 0, failed: 0, remaining, errors: [] as string[] };
  for (const p of batch) {
    const r = await generatePreviewForPhoto(p.id, { force: opts.force, settings, logo });
    if (r.ok && r.skipped) summary.skipped++;
    else if (r.ok) summary.processed++;
    else {
      summary.failed++;
      if (r.error) summary.errors.push(r.error);
    }
  }
  return summary;
}

/** All galleries that still need (re)generation, one gallery at a time. */
export async function generatePreviewsAll(opts: { force?: boolean } = {}) {
  const db = createAdminClient();
  const { data } = await db.from("galleries").select("id").order("created_at", { ascending: false }).limit(50);
  const totals = { processed: 0, skipped: 0, failed: 0, remaining: 0, errors: [] as string[], galleries: 0 };
  for (const g of data ?? []) {
    const r = await generatePreviewsForGallery(g.id, { force: opts.force, limit: 15 });
    totals.processed += r.processed;
    totals.skipped += r.skipped;
    totals.failed += r.failed;
    totals.remaining += r.remaining;
    totals.errors.push(...r.errors.slice(0, 3));
    totals.galleries++;
    if (totals.processed + totals.failed >= 25) break;
  }
  return totals;
}
