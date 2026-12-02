import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { PHOTO_BUCKET } from "@/lib/storage";
import type { GalleryPreviewLink, SampleGallery, SamplesResponse } from "./types";

/**
 * Contract helpers for (a) Aileen's invoice email and (b) the locked
 * customer gallery. Both paths only ever expose the watermarked preview.
 * Original and thumb paths are never signed or returned.
 */

const MAX_TTL = 3600;
const DEFAULT_TTL = 3600;

function ttlSeconds(n?: number) {
  const v = Number(n ?? DEFAULT_TTL);
  return Number.isFinite(v) && v > 0 ? Math.min(MAX_TTL, Math.floor(v)) : DEFAULT_TTL;
}

export interface SampleQuery {
  galleryId?: string;
  projectId?: string;
  customerId?: string;
  /** Default true: invoice samples only. False: every photo that has a preview. */
  samplesOnly?: boolean;
  ttl?: number;
  limit?: number;
}

/**
 * Signed URLs of watermarked previews, for emails and internal callers.
 * Never includes original or thumb URLs.
 */
export async function getWatermarkedSamples(q: SampleQuery): Promise<SamplesResponse> {
  if (!q.galleryId && !q.projectId && !q.customerId) {
    throw Object.assign(new Error("Pass gallery_id, project_id or customer_id"), { status: 422 });
  }
  const db = createAdminClient();
  let gq = db.from("galleries").select("id, title, project_id, customer_id");
  if (q.galleryId) gq = gq.eq("id", q.galleryId);
  if (q.projectId) gq = gq.eq("project_id", q.projectId);
  if (q.customerId) gq = gq.eq("customer_id", q.customerId);
  const { data: galleries, error } = await gq.limit(50);
  if (error) throw error;

  const ttl = ttlSeconds(q.ttl);
  const samplesOnly = q.samplesOnly !== false;
  const limit = Math.min(Math.max(q.limit ?? 40, 1), 100);
  const out: SampleGallery[] = [];

  for (const g of galleries ?? []) {
    let pq = db
      .from("photos")
      .select("id, filename, is_sample, preview_path")
      .eq("gallery_id", g.id)
      .eq("status", "uploaded")
      .not("preview_path", "is", null)
      .order("sort_order")
      .limit(limit);
    if (samplesOnly) pq = pq.eq("is_sample", true);
    const { data: photos } = await pq;
    const rows = (photos ?? []).filter((p) => typeof p.preview_path === "string" && p.preview_path.length > 0);
    // Sign ONLY preview_path values.
    const paths = rows.map((p) => p.preview_path as string);
    // Sign ONLY the preview paths, in the same order as `rows`.
    const signed = paths.length ? ((await db.storage.from(PHOTO_BUCKET).createSignedUrls(paths, ttl)).data ?? []) : [];
    out.push({
      gallery_id: g.id,
      project_id: g.project_id,
      customer_id: g.customer_id,
      title: g.title,
      photos: rows.flatMap((p, i) => {
        const url = signed[i]?.signedUrl;
        return url ? [{ photo_id: p.id, filename: p.filename, is_sample: Boolean(p.is_sample), url }] : [];
      }),
    });
  }

  return { ok: true, kind: "preview", ttl_seconds: ttl, samples_only: samplesOnly, galleries: out };
}

/**
 * Relative /api/files/{id}?v=preview links for the locked customer gallery
 * view. The existing /api/files route enforces the lock (preview only).
 * Originals are never linked.
 */
export async function getLockedGalleryPreviewLinks(galleryId: string): Promise<GalleryPreviewLink[]> {
  const db = createAdminClient();
  const { data } = await db
    .from("photos")
    .select("id, filename, is_sample, preview_path")
    .eq("gallery_id", galleryId)
    .eq("status", "uploaded")
    .not("preview_path", "is", null)
    .order("sort_order")
    .limit(500);
  return (data ?? [])
    .filter((p) => p.preview_path)
    .map((p) => ({
      photo_id: p.id,
      filename: p.filename,
      is_sample: Boolean(p.is_sample),
      href: `/api/files/${p.id}?v=preview`,
    }));
}
