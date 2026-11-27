import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

export const PHOTO_BUCKET = "photos";

/**
 * Private bucket layout:
 *   {customerId}/{projectId}/originals/{photoId}.{ext}
 *   {customerId}/{projectId}/previews/{photoId}.jpg   (watermarked, Peter)
 *   {customerId}/{projectId}/thumbs/{photoId}.jpg
 */
export const storagePaths = {
  original: (customerId: string, projectId: string, photoId: string, ext: string) =>
    `${customerId}/${projectId}/originals/${photoId}.${ext.replace(/^\./, "").toLowerCase()}`,
  preview: (customerId: string, projectId: string, photoId: string) =>
    `${customerId}/${projectId}/previews/${photoId}.jpg`,
  thumb: (customerId: string, projectId: string, photoId: string) =>
    `${customerId}/${projectId}/thumbs/${photoId}.jpg`,
};

const ttl = () => {
  const n = Number(process.env.SIGNED_URL_TTL_SECONDS ?? 120);
  return Number.isFinite(n) && n > 0 && n <= 3600 ? n : 120;
};

/**
 * Short-lived signed URL for a private file.
 * NEVER call this before the access check in src/lib/access.ts passes.
 */
export async function signedUrl(
  path: string,
  opts: { download?: boolean | string } = {},
): Promise<string> {
  const db = createAdminClient();
  const { data, error } = await db.storage
    .from(PHOTO_BUCKET)
    .createSignedUrl(path, ttl(), opts.download ? { download: opts.download } : undefined);
  if (error || !data) throw error ?? new Error("Could not sign URL");
  return data.signedUrl;
}

/**
 * Signed upload URL so the browser uploads large files straight to
 * storage without passing through the server. Admin-only callers.
 */
export async function signedUploadUrl(path: string) {
  const db = createAdminClient();
  const { data, error } = await db.storage.from(PHOTO_BUCKET).createSignedUploadUrl(path);
  if (error || !data) throw error ?? new Error("Could not create upload URL");
  return data; // { signedUrl, token, path }
}
