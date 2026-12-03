import "server-only";
import { timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSession, type Session } from "@/lib/auth";

/**
 * CENTRAL ACCESS CHECK (Contract C)
 *
 * Every protected API route and every file request goes through these
 * functions. Access is decided here on the server, never by hiding
 * buttons in the UI. Lookups use the service role so the answer does
 * not depend on RLS, and RLS stays on as a second layer for direct
 * reads with the user's session.
 */

export type Decision =
  | { allowed: true }
  | { allowed: false; status: 401 | 403 | 404; reason: string };

const deny = (status: 401 | 403 | 404, reason: string): Decision => ({
  allowed: false,
  status,
  reason,
});
const allow: Decision = { allowed: true };

export async function canAccessCustomer(
  session: Session | null,
  customerId: string,
): Promise<Decision> {
  if (!session) return deny(401, "Not signed in");
  if (session.profile.role === "admin") return allow;
  return session.profile.customer_id === customerId
    ? allow
    : deny(404, "Not found");
}

export async function canAccessProject(
  session: Session | null,
  projectId: string,
): Promise<Decision> {
  if (!session) return deny(401, "Not signed in");
  if (session.profile.role === "admin") return allow;

  const db = createAdminClient();
  const { data } = await db
    .from("projects")
    .select("customer_id")
    .eq("id", projectId)
    .maybeSingle();
  if (!data) return deny(404, "Not found");
  return canAccessCustomer(session, data.customer_id);
}

export async function canAccessInvoice(
  session: Session | null,
  invoiceId: string,
): Promise<Decision> {
  if (!session) return deny(401, "Not signed in");
  if (session.profile.role === "admin") return allow;

  const db = createAdminClient();
  const { data } = await db
    .from("invoices")
    .select("customer_id, status")
    .eq("id", invoiceId)
    .maybeSingle();
  if (!data || data.status === "draft") return deny(404, "Not found");
  return canAccessCustomer(session, data.customer_id);
}

export async function isGalleryUnlocked(galleryId: string): Promise<boolean> {
  const db = createAdminClient();
  const { data, error } = await db.rpc("gallery_is_unlocked", { g_id: galleryId });
  if (error) throw error;
  return data === true;
}

export type PhotoVariant = "original" | "preview" | "thumb";

export type PhotoDecision =
  | { allowed: true; path: string; download: boolean; galleryId: string; filename: string; isCustomer: boolean }
  | { allowed: false; status: 401 | 403 | 404; reason: string };

/**
 * Decide whether the current user may receive a given photo file.
 *
 * - Admin: any variant.
 * - Customer, gallery not theirs or access revoked: 404.
 * - Customer, gallery LOCKED (invoice unpaid): only the watermarked
 *   preview, and only if one exists. Originals and thumbs are refused,
 *   because thumbs are made from the unwatermarked original.
 * - Customer, gallery UNLOCKED: any variant.
 */
export async function canAccessPhoto(
  session: Session | null,
  photoId: string,
  variant: PhotoVariant,
): Promise<PhotoDecision> {
  if (!session) return { allowed: false, status: 401, reason: "Not signed in" };

  const db = createAdminClient();
  const { data: photo } = await db
    .from("photos")
    .select(
      "id, filename, original_path, preview_path, thumb_path, gallery:galleries!inner(id, customer_id, access_granted)",
    )
    .eq("id", photoId)
    .maybeSingle<{
      id: string;
      filename: string;
      original_path: string;
      preview_path: string | null;
      thumb_path: string | null;
      gallery: { id: string; customer_id: string; access_granted: boolean };
    }>();

  if (!photo) return { allowed: false, status: 404, reason: "Not found" };

  const pathFor = (v: PhotoVariant) =>
    v === "original" ? photo.original_path : v === "preview" ? photo.preview_path : photo.thumb_path;

  if (session.profile.role === "admin") {
    const path = pathFor(variant);
    return path
      ? { allowed: true, path, download: variant === "original", galleryId: photo.gallery.id, filename: photo.filename, isCustomer: false }
      : { allowed: false, status: 404, reason: "File variant not available" };
  }

  const g = photo.gallery;
  if (g.customer_id !== session.profile.customer_id || !g.access_granted) {
    return { allowed: false, status: 404, reason: "Not found" };
  }

  const unlocked = await isGalleryUnlocked(g.id);
  if (!unlocked && variant !== "preview") {
    return { allowed: false, status: 403, reason: "Gallery is locked until the invoice is paid" };
  }

  const path = pathFor(variant);
  if (!path) return { allowed: false, status: 404, reason: "File variant not available" };
  return { allowed: true, path, download: variant === "original", galleryId: g.id, filename: photo.filename, isCustomer: true };
}

/**
 * For server-to-server calls between modules (e.g. Peter's booking form
 * handler calling the Customer API). Accepts either a signed-in admin
 * or the INTERNAL_API_SECRET in the `x-internal-secret` header.
 */
export async function requireAdminOrInternal(request: Request): Promise<Decision> {
  const header = request.headers.get("x-internal-secret");
  const secret = process.env.INTERNAL_API_SECRET;
  if (header && secret) {
    const a = Buffer.from(header);
    const b = Buffer.from(secret);
    if (a.length === b.length && timingSafeEqual(a, b)) return allow;
    return deny(401, "Invalid internal secret");
  }

  const session = await getSession();
  if (!session) return deny(401, "Not signed in");
  return session.profile.role === "admin" ? allow : deny(403, "Admins only");
}

/** Standard JSON error response for a failed decision. */
export function denyResponse(d: { status: number; reason: string }) {
  return Response.json({ error: d.reason }, { status: d.status });
}
