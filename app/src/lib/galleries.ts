import "server-only";
import sharp from "sharp";
import { createAdminClient } from "@/lib/supabase/admin";
import { PHOTO_BUCKET, storagePaths } from "@/lib/storage";

/**
 * A5 Galleries and photo uploads (Aileen).
 *
 * Upload flow (keeps big files off the app server):
 *   1. prepareUploads()  -> a 'pending' photo row + a one-time signed upload
 *                           URL per file
 *   2. browser PUTs each file straight to storage (with progress)
 *   3. completeUpload()  -> checks the file is really there and is an image,
 *                           makes a thumbnail, marks the photo 'uploaded'
 *
 * Every function here uses the service role, so callers MUST check that
 * the user is an admin first.
 */

export const MAX_PHOTO_BYTES = 50 * 1024 * 1024; // Supabase free-plan per-file maximum
export const PHOTO_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/tiff": "tif",
};
const MAX_FILES_PER_BATCH = 100;
const THUMB_SIZE = 640;

export class GalleryError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

interface GalleryRow {
  id: string;
  project_id: string;
  customer_id: string;
  delivery_status: string;
}

async function getGallery(galleryId: string): Promise<GalleryRow> {
  const db = createAdminClient();
  const { data } = await db
    .from("galleries")
    .select("id, project_id, customer_id, delivery_status")
    .eq("id", galleryId)
    .maybeSingle<GalleryRow>();
  if (!data) throw new GalleryError("Gallery not found", 404);
  return data;
}

/** Returns the project's gallery, creating it the first time. */
export async function ensureGalleryForProject(projectId: string, title?: string | null): Promise<string> {
  const db = createAdminClient();
  const { data: existing } = await db.from("galleries").select("id").eq("project_id", projectId).maybeSingle();
  if (existing) return existing.id;

  const { data: project } = await db
    .from("projects")
    .select("id, customer_id, title")
    .eq("id", projectId)
    .maybeSingle();
  if (!project) throw new GalleryError("Project not found", 404);

  const { data, error } = await db
    .from("galleries")
    .insert({ project_id: project.id, customer_id: project.customer_id, title: (title && title.trim()) || project.title })
    .select("id")
    .single();
  if (error) {
    // Created at the same moment by another request (unique project_id)
    if (error.code === "23505") {
      const { data: again } = await db.from("galleries").select("id").eq("project_id", projectId).single();
      return again!.id;
    }
    throw error;
  }
  return data.id;
}

export interface UploadRequestFile {
  name: string;
  size: number;
  type: string;
}

export interface PreparedUpload {
  photoId: string;
  name: string;
  signedUrl: string;
}

export async function prepareUploads(galleryId: string, files: UploadRequestFile[]): Promise<PreparedUpload[]> {
  if (!Array.isArray(files) || files.length === 0) throw new GalleryError("No files");
  if (files.length > MAX_FILES_PER_BATCH) throw new GalleryError(`Upload at most ${MAX_FILES_PER_BATCH} photos at a time`);
  for (const f of files) {
    if (!PHOTO_TYPES[f.type]) throw new GalleryError(`${f.name}: only JPG, PNG, WebP or TIFF photos`);
    if (!(f.size > 0) || f.size > MAX_PHOTO_BYTES) throw new GalleryError(`${f.name}: must be 50 MB or smaller`);
  }

  const gallery = await getGallery(galleryId);
  const db = createAdminClient();

  const { data: last } = await db
    .from("photos")
    .select("sort_order")
    .eq("gallery_id", galleryId)
    .order("sort_order", { ascending: false })
    .limit(1);
  let order = (last?.[0]?.sort_order ?? 0) + 1;

  const out: PreparedUpload[] = [];
  for (const f of files) {
    const photoId = crypto.randomUUID();
    const path = storagePaths.original(gallery.customer_id, gallery.project_id, photoId, PHOTO_TYPES[f.type]);

    const { error: rowErr } = await db.from("photos").insert({
      id: photoId,
      gallery_id: galleryId,
      filename: f.name.slice(0, 255),
      content_type: f.type,
      size_bytes: f.size,
      original_path: path,
      status: "pending",
      sort_order: order++,
    });
    if (rowErr) throw rowErr;

    const { data, error } = await db.storage.from(PHOTO_BUCKET).createSignedUploadUrl(path);
    if (error || !data) throw error ?? new Error("Could not create upload URL");
    out.push({ photoId, name: f.name, signedUrl: data.signedUrl });
  }
  return out;
}

export interface CompletedUpload {
  photoId: string;
  width: number | null;
  height: number | null;
  thumb: boolean;
}

export async function completeUpload(photoId: string): Promise<CompletedUpload> {
  const db = createAdminClient();
  const { data: photo } = await db
    .from("photos")
    .select("id, gallery_id, original_path, status, galleries!inner(project_id, customer_id)")
    .eq("id", photoId)
    .maybeSingle<{
      id: string;
      gallery_id: string;
      original_path: string;
      status: string;
      galleries: { project_id: string; customer_id: string };
    }>();
  if (!photo) throw new GalleryError("Photo not found", 404);

  const { data: blob, error: dlErr } = await db.storage.from(PHOTO_BUCKET).download(photo.original_path);
  if (dlErr || !blob) {
    await db.from("photos").update({ status: "failed" }).eq("id", photoId);
    throw new GalleryError("The file did not arrive in storage. Try uploading it again.", 409);
  }

  const original = Buffer.from(await blob.arrayBuffer());
  let width: number | null = null;
  let height: number | null = null;
  let thumbPath: string | null = null;

  try {
    const img = sharp(original, { failOn: "error" });
    const meta = await img.metadata();
    // EXIF orientation 5-8 means the photo is shown rotated 90°
    const rotated = (meta.orientation ?? 1) >= 5;
    width = (rotated ? meta.height : meta.width) ?? null;
    height = (rotated ? meta.width : meta.height) ?? null;

    const thumb = await sharp(original)
      .rotate()
      .resize(THUMB_SIZE, THUMB_SIZE, { fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 78, mozjpeg: true })
      .toBuffer();
    thumbPath = storagePaths.thumb(photo.galleries.customer_id, photo.galleries.project_id, photoId);
    const { error: upErr } = await db.storage
      .from(PHOTO_BUCKET)
      .upload(thumbPath, thumb, { contentType: "image/jpeg", upsert: true });
    if (upErr) thumbPath = null;
  } catch {
    // Not a readable image: remove it rather than keep a broken photo
    await db.storage.from(PHOTO_BUCKET).remove([photo.original_path]);
    await db.from("photos").update({ status: "failed" }).eq("id", photoId);
    throw new GalleryError("That file is not a readable photo.", 422);
  }

  const { error } = await db
    .from("photos")
    .update({
      status: "uploaded",
      width,
      height,
      thumb_path: thumbPath,
      size_bytes: original.length,
      uploaded_at: new Date().toISOString(),
    })
    .eq("id", photoId);
  if (error) throw error;

  await refreshGalleryStatus(photo.gallery_id);

  // P7: watermarked preview for the locked gallery (and invoice samples).
  // Failure must not fail the upload; the original is already safely stored.
  try {
    const { generatePreviewForPhoto } = await import("@/lib/watermark/generate");
    await generatePreviewForPhoto(photoId, { force: true });
  } catch (e) {
    console.error("watermark preview failed", e);
  }

  return { photoId, width, height, thumb: Boolean(thumbPath) };
}

export async function deletePhoto(photoId: string): Promise<void> {
  const db = createAdminClient();
  const { data: photo } = await db
    .from("photos")
    .select("id, gallery_id, original_path, preview_path, thumb_path")
    .eq("id", photoId)
    .maybeSingle();
  if (!photo) throw new GalleryError("Photo not found", 404);

  const paths = [photo.original_path, photo.preview_path, photo.thumb_path].filter(Boolean) as string[];
  if (paths.length) await db.storage.from(PHOTO_BUCKET).remove(paths);
  await db.from("photos").delete().eq("id", photoId);
  await refreshGalleryStatus(photo.gallery_id);
}

/** Delete many photos from one gallery at once (files + rows). */
export async function deletePhotos(galleryId: string, photoIds: string[]): Promise<number> {
  if (!photoIds.length) return 0;
  if (photoIds.length > 1000) throw new GalleryError("Delete at most 1000 photos at a time");
  const db = createAdminClient();
  const { data: rows, error } = await db
    .from("photos")
    .select("id, original_path, preview_path, thumb_path")
    .eq("gallery_id", galleryId)
    .in("id", photoIds);
  if (error) throw error;
  if (!rows?.length) return 0;

  const paths = rows.flatMap((r) => [r.original_path, r.preview_path, r.thumb_path]).filter(Boolean) as string[];
  for (let i = 0; i < paths.length; i += 900) {
    await db.storage.from(PHOTO_BUCKET).remove(paths.slice(i, i + 900));
  }
  const ids = rows.map((r) => r.id);
  await db.from("photos").delete().eq("gallery_id", galleryId).in("id", ids);
  await refreshGalleryStatus(galleryId);
  return ids.length;
}

/** Removes every stored photo file for a customer (before deleting the customer). */
export async function deleteCustomerFiles(customerId: string): Promise<void> {
  await deleteFilesForGalleries({ customerId });
}

/** Removes every stored photo file for one project (before deleting the project). */
export async function deleteProjectFiles(projectId: string): Promise<void> {
  await deleteFilesForGalleries({ projectId });
}

async function deleteFilesForGalleries(where: { customerId?: string; projectId?: string }): Promise<void> {
  const db = createAdminClient();
  let q = db.from("galleries").select("id");
  if (where.customerId) q = q.eq("customer_id", where.customerId);
  if (where.projectId) q = q.eq("project_id", where.projectId);
  const { data: galleries } = await q;
  const galleryIds = (galleries ?? []).map((g) => g.id);
  if (!galleryIds.length) return;
  const { data: rows } = await db
    .from("photos")
    .select("original_path, preview_path, thumb_path")
    .in("gallery_id", galleryIds);
  const paths = (rows ?? []).flatMap((r) => [r.original_path, r.preview_path, r.thumb_path]).filter(Boolean) as string[];
  for (let i = 0; i < paths.length; i += 900) {
    await db.storage.from(PHOTO_BUCKET).remove(paths.slice(i, i + 900));
  }
}

export async function setSample(photoId: string, isSample: boolean): Promise<void> {
  const db = createAdminClient();
  const { error, count } = await db
    .from("photos")
    .update({ is_sample: isSample }, { count: "exact" })
    .eq("id", photoId)
    .eq("status", "uploaded");
  if (error) throw error;
  if (!count) throw new GalleryError("Photo not found", 404);
  // If this was just marked as an invoice sample and it has no preview yet, make one now.
  if (isSample) {
    try {
      const { generatePreviewForPhoto } = await import("@/lib/watermark/generate");
      await generatePreviewForPhoto(photoId);
    } catch (e) {
      console.error("watermark preview failed", e);
    }
  }
}

/** Grant or remove the customer's access to a gallery, with an audit log entry. */
export async function setGalleryAccess(galleryId: string, granted: boolean, actorId: string): Promise<void> {
  const db = createAdminClient();
  await getGallery(galleryId);
  const { error } = await db.from("galleries").update({ access_granted: granted }).eq("id", galleryId);
  if (error) throw error;
  await db.from("gallery_access_log").insert({
    gallery_id: galleryId,
    action: granted ? "grant" : "revoke",
    actor_id: actorId,
  });
}

/**
 * Keeps delivery status and project status in step with uploads:
 * first photo in -> gallery "uploaded", project "uploaded" (if it was
 * booked/shot) and it leaves the upload queue. Last photo removed before
 * delivery -> back to "not uploaded". Locked/released are set by A6/A7.
 */
export async function refreshGalleryStatus(galleryId: string): Promise<void> {
  const db = createAdminClient();
  const gallery = await getGallery(galleryId);
  const { count } = await db
    .from("photos")
    .select("id", { count: "exact", head: true })
    .eq("gallery_id", galleryId)
    .eq("status", "uploaded");
  const hasPhotos = (count ?? 0) > 0;

  if (hasPhotos && gallery.delivery_status === "not_uploaded") {
    await db.from("galleries").update({ delivery_status: "uploaded" }).eq("id", galleryId);
    await db
      .from("projects")
      .update({ status: "uploaded", ready_for_upload: false })
      .eq("id", gallery.project_id)
      .in("status", ["booked", "shot"]);
    await db.from("projects").update({ ready_for_upload: false }).eq("id", gallery.project_id);
    // P6: leave the appointments "Ready for upload" queue once a gallery has photos
    await db.from("appointments").update({ ready_for_upload: false }).eq("project_id", gallery.project_id).eq("ready_for_upload", true);
  } else if (!hasPhotos && gallery.delivery_status === "uploaded") {
    await db.from("galleries").update({ delivery_status: "not_uploaded" }).eq("id", galleryId);
  }
}

/** Short-lived signed URLs for many thumbnails at once (admin pages). */
export async function signThumbs(paths: string[], seconds = 900): Promise<Record<string, string>> {
  if (!paths.length) return {};
  const db = createAdminClient();
  const { data } = await db.storage.from(PHOTO_BUCKET).createSignedUrls(paths, seconds);
  const out: Record<string, string> = {};
  for (const row of data ?? []) if (row.path && row.signedUrl) out[row.path] = row.signedUrl;
  return out;
}
