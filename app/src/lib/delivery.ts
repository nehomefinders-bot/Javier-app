import "server-only";
import { Resend } from "resend";
import { createAdminClient } from "@/lib/supabase/admin";
import { emailFromAddress, publicSiteUrl, resendConfigured } from "@/lib/email/send";
import { escapeHtml } from "@/lib/email/escape";
import { PHOTO_BUCKET } from "@/lib/storage";

/**
 * A7 PAYMENT-CONTROLLED DELIVERY
 *
 * - releaseGallery: unlock a gallery (automatically when every invoice on the
 *   project is paid, or manually by the admin) and email the client.
 * - relockGallery: undo a manual release.
 * - recordDownload: client downloads move the gallery to "downloaded" and the
 *   project to "delivered".
 * - sendGalleryReadyEmail: the "Your photos are ready" email (once per release
 *   unless forced). Never throws; failures go to email_log.
 *
 * Whether a client may see full-resolution files is still decided only by
 * gallery_is_unlocked() through src/lib/access.ts.
 */

export class DeliveryError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

interface GalleryRow {
  id: string;
  project_id: string;
  customer_id: string;
  title: string;
  delivery_status: string;
  access_granted: boolean;
  released_at: string | null;
  released_by: string | null;
  download_count: number;
  first_downloaded_at: string | null;
  ready_email_sent_at: string | null;
}

const GALLERY_COLS =
  "id, project_id, customer_id, title, delivery_status, access_granted, released_at, released_by, download_count, first_downloaded_at, ready_email_sent_at";

async function loadGallery(galleryId: string): Promise<GalleryRow> {
  const db = createAdminClient();
  const { data, error } = await db.from("galleries").select(GALLERY_COLS).eq("id", galleryId).maybeSingle<GalleryRow>();
  if (error) throw error;
  if (!data) throw new DeliveryError("Gallery not found", 404);
  return data;
}

export async function releaseGallery(
  galleryId: string,
  opts: { actorId: string | null; note?: string | null; auto?: boolean; sendEmail?: boolean },
): Promise<{ released: boolean; email: GalleryEmailResult | null }> {
  const db = createAdminClient();
  const gallery = await loadGallery(galleryId);
  if (gallery.released_at) return { released: false, email: null };

  const { count } = await db
    .from("photos")
    .select("id", { count: "exact", head: true })
    .eq("gallery_id", galleryId)
    .eq("status", "uploaded");
  if (!opts.auto && !count) throw new DeliveryError("Upload photos before releasing the gallery");

  const { error } = await db
    .from("galleries")
    .update({
      released_at: new Date().toISOString(),
      released_by: opts.auto ? null : opts.actorId,
      delivery_status:
        gallery.delivery_status === "downloaded" ? "downloaded" : count ? "released" : gallery.delivery_status,
      ready_email_sent_at: null,
    })
    .eq("id", galleryId)
    .is("released_at", null);
  if (error) throw error;

  await db.from("gallery_access_log").insert({
    gallery_id: galleryId,
    action: opts.auto ? "auto_release" : "manual_release",
    actor_id: opts.auto ? null : opts.actorId,
    note: opts.note?.trim() || null,
  });

  const email = opts.sendEmail === false || !count ? null : await sendGalleryReadyEmail(galleryId);
  return { released: true, email };
}

/** Undo a release. If every invoice is paid the gallery stays unlocked anyway (payment rule wins). */
export async function relockGallery(galleryId: string, actorId: string, note?: string | null): Promise<void> {
  const db = createAdminClient();
  const gallery = await loadGallery(galleryId);
  if (!gallery.released_at) return;
  const { error } = await db
    .from("galleries")
    .update({
      released_at: null,
      released_by: null,
      delivery_status: ["released", "downloaded"].includes(gallery.delivery_status) ? "locked" : gallery.delivery_status,
    })
    .eq("id", galleryId);
  if (error) throw error;
  await db.from("gallery_access_log").insert({
    gallery_id: galleryId,
    action: "relock",
    actor_id: actorId,
    note: note?.trim() || null,
  });
}

/** Client download (single photo or Download all). Admin downloads are not counted. */
export async function recordDownload(galleryId: string, what: "photo" | "all"): Promise<void> {
  const db = createAdminClient();
  const gallery = await loadGallery(galleryId);
  const now = new Date().toISOString();
  const first = !gallery.first_downloaded_at;

  await db
    .from("galleries")
    .update({
      download_count: (gallery.download_count ?? 0) + 1,
      last_downloaded_at: now,
      first_downloaded_at: gallery.first_downloaded_at ?? now,
      delivery_status: "downloaded",
    })
    .eq("id", galleryId);

  // The client has the files: the job is delivered.
  await db.from("projects").update({ status: "delivered" }).eq("id", gallery.project_id).in("status", ["paid", "invoiced", "uploaded"]);

  if (first) {
    await db.from("gallery_access_log").insert({
      gallery_id: galleryId,
      action: "download",
      note: what === "all" ? "First download by the client (Download all)" : "First download by the client",
    });
  }
}

export type GalleryEmailResult = { status: "sent" | "failed" | "skipped_no_key" | "already_sent" | "no_email"; error?: string };

/**
 * "Your photos are ready" email to the client, with a link to the gallery in
 * their portal. Sent once per release; pass force to send again.
 */
export async function sendGalleryReadyEmail(galleryId: string, opts: { force?: boolean } = {}): Promise<GalleryEmailResult> {
  try {
    const db = createAdminClient();
    const gallery = await loadGallery(galleryId);
    if (gallery.ready_email_sent_at && !opts.force) return { status: "already_sent" };

    const [{ data: customer }, { data: profile }, { count }] = await Promise.all([
      db.from("customers").select("full_name, email").eq("id", gallery.customer_id).maybeSingle(),
      db.from("business_profile").select("friendly_name, email, phone").eq("id", true).maybeSingle(),
      db.from("photos").select("id", { count: "exact", head: true }).eq("gallery_id", galleryId).eq("status", "uploaded"),
    ]);
    const to = customer?.email?.trim();
    if (!to) return { status: "no_email" };

    const business = profile?.friendly_name?.trim() || "Javier Rosa Photography";
    const url = `${publicSiteUrl()}/portal/galleries/${galleryId}`;
    const content = galleryReadyEmail({
      customerName: customer?.full_name || "there",
      business,
      galleryTitle: gallery.title,
      photoCount: count ?? 0,
      url,
      replyTo: profile?.email ?? null,
      phone: profile?.phone ?? null,
    });

    let status: GalleryEmailResult["status"] = "sent";
    let errorMessage: string | undefined;
    if (!resendConfigured()) {
      status = "skipped_no_key";
    } else {
      try {
        const resend = new Resend(process.env.RESEND_API_KEY!.trim());
        const { error } = await resend.emails.send({
          from: emailFromAddress(),
          to,
          replyTo: profile?.email || undefined,
          subject: content.subject,
          html: content.html,
          text: content.text,
        });
        if (error) throw new Error(error.message);
      } catch (e) {
        status = "failed";
        errorMessage = e instanceof Error ? e.message : "Email send failed";
        console.error("gallery ready email failed", galleryId, errorMessage);
      }
    }

    await db.from("email_log").insert({
      kind: "gallery_ready",
      to_email: to,
      gallery_id: galleryId,
      status,
      error: errorMessage ?? null,
      provider: "resend",
    });
    if (status === "sent") {
      await db.from("galleries").update({ ready_email_sent_at: new Date().toISOString() }).eq("id", galleryId);
      await db.from("gallery_access_log").insert({ gallery_id: galleryId, action: "ready_email", note: `Sent to ${to}` });
    }
    return { status, error: errorMessage };
  } catch (e) {
    const message = e instanceof Error ? e.message : "Email send failed";
    console.error("gallery ready email crashed", galleryId, message);
    return { status: "failed", error: message };
  }
}

export function galleryReadyEmail(input: {
  customerName: string;
  business: string;
  galleryTitle: string;
  photoCount: number;
  url: string;
  replyTo: string | null;
  phone: string | null;
}): { subject: string; html: string; text: string } {
  const photos = `${input.photoCount} photo${input.photoCount === 1 ? "" : "s"}`;
  const subject = `Your photos are ready: ${input.galleryTitle}`;
  const text = [
    `Hello ${input.customerName},`,
    "",
    `Your gallery "${input.galleryTitle}" (${photos}) is ready to view and download in full resolution.`,
    "",
    `Open your gallery: ${input.url}`,
    "",
    "Sign in with this email address. We'll send you a sign-in link.",
    "",
    input.business,
    input.phone ? input.phone : null,
    input.replyTo ? input.replyTo : null,
  ]
    .filter((l) => l !== null)
    .join("\n");

  const html = `<!DOCTYPE html><html><body style="margin:0;background:#f7f3ec;font-family:Georgia,serif;color:#1f1c18;line-height:1.55">
<div style="max-width:560px;margin:0 auto;padding:32px 24px">
  <p style="font-size:13px;letter-spacing:.12em;text-transform:uppercase;color:#a8823c;margin:0 0 18px">${escapeHtml(input.business)}</p>
  <h1 style="font-size:26px;font-weight:normal;margin:0 0 16px">Your photos are ready</h1>
  <p>Hello ${escapeHtml(input.customerName)},</p>
  <p>Your gallery <strong>${escapeHtml(input.galleryTitle)}</strong> (${photos}) is ready to view and download in full resolution.</p>
  <p style="margin:28px 0">
    <a href="${escapeHtml(input.url)}" style="background:#1d2a44;color:#fff;text-decoration:none;padding:13px 24px;border-radius:6px;display:inline-block">Open your gallery</a>
  </p>
  <p style="font-size:14px;color:#6b6358">Sign in with this email address. We'll send you a sign-in link.</p>
  <p style="margin-top:32px">${escapeHtml(input.business)}${input.phone ? `<br/>${escapeHtml(input.phone)}` : ""}${input.replyTo ? `<br/>${escapeHtml(input.replyTo)}` : ""}</p>
</div>
</body></html>`;
  return { subject, html, text };
}

/** Signed URLs for every original in a gallery, for Download all. Call only after the access check. */
export async function signedOriginals(galleryId: string, seconds = 900): Promise<{ name: string; url: string; size: number | null }[]> {
  const db = createAdminClient();
  const { data: photos, error } = await db
    .from("photos")
    .select("id, filename, original_path, size_bytes")
    .eq("gallery_id", galleryId)
    .eq("status", "uploaded")
    .order("sort_order")
    .returns<{ id: string; filename: string; original_path: string; size_bytes: number | null }[]>();
  if (error) throw error;
  if (!photos?.length) return [];

  const { data: signed, error: signErr } = await db.storage
    .from(PHOTO_BUCKET)
    .createSignedUrls(photos.map((p) => p.original_path), seconds);
  if (signErr) throw signErr;
  const byPath = new Map((signed ?? []).map((s) => [s.path, s.signedUrl]));

  // Unique file names inside the zip.
  const used = new Map<string, number>();
  return photos.flatMap((p) => {
    const url = byPath.get(p.original_path);
    if (!url) return [];
    const clean = (p.filename || `${p.id}.jpg`).replace(/[\\/:*?"<>|]+/g, "_");
    const n = used.get(clean.toLowerCase()) ?? 0;
    used.set(clean.toLowerCase(), n + 1);
    const name = n === 0 ? clean : clean.replace(/(\.[^.]*)?$/, (ext) => ` (${n + 1})${ext}`);
    return [{ name, url, size: p.size_bytes }];
  });
}
