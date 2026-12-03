import Link from "next/link";
import { notFound } from "next/navigation";
import { requireCustomer } from "@/lib/auth";
import { isGalleryUnlocked } from "@/lib/access";
import { createClient } from "@/lib/supabase/server";
import { signThumbs } from "@/lib/galleries";
import { formatMoney } from "@/lib/invoices";
import { DownloadAllButton } from "@/components/DownloadAllButton";
import "../../portal.css";

export const dynamic = "force-dynamic";

interface GalleryRow {
  id: string;
  title: string;
  project_id: string;
  delivery_status: string;
  released_at: string | null;
}

interface PhotoRow {
  id: string;
  filename: string;
  preview_path: string | null;
  thumb_path: string | null;
  width: number | null;
  height: number | null;
}

/**
 * Client gallery (A7).
 * Locked (invoice unpaid): watermarked previews only, no downloads.
 * Unlocked (paid, or released by Javier): clean images, per-photo
 * download and Download all. Every file still goes through the central
 * access check in /api/files and /api/galleries/{id}/download.
 */
export default async function PortalGallery({ params }: { params: Promise<{ id: string }> }) {
  await requireCustomer();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  // RLS: only the client's own galleries with access granted come back.
  const supabase = await createClient();
  const { data: gallery } = await supabase
    .from("galleries")
    .select("id, title, project_id, delivery_status, released_at")
    .eq("id", id)
    .maybeSingle<GalleryRow>();
  if (!gallery) notFound();

  const unlocked = await isGalleryUnlocked(gallery.id);

  const { data: photoRows } = await supabase
    .from("photos")
    .select("id, filename, preview_path, thumb_path, width, height")
    .eq("gallery_id", gallery.id)
    .eq("status", "uploaded")
    .order("sort_order")
    .returns<PhotoRow[]>();
  const all = photoRows ?? [];

  // Locked: only photos that already have a watermarked preview are shown.
  const visible = unlocked ? all : all.filter((p) => p.preview_path);
  const paths = visible
    .map((p) => (unlocked ? p.thumb_path ?? p.preview_path : p.preview_path))
    .filter(Boolean) as string[];
  const signed = await signThumbs(paths, 1800);

  const { data: openInvoices } = unlocked
    ? { data: [] as { id: string; number: string; amount_cents: number; currency: string; pay_token: string }[] }
    : await supabase
        .from("invoices")
        .select("id, number, amount_cents, currency, pay_token")
        .eq("project_id", gallery.project_id)
        .in("status", ["sent", "partially_paid"])
        .order("created_at");

  return (
    <div className="pg">
      <p className="pg-back">
        <Link href="/portal">← Your projects</Link>
      </p>

      <div className="pg-head">
        <div>
          <h1>{gallery.title}</h1>
          <p className="muted">
            {all.length} photo{all.length === 1 ? "" : "s"}
            {" · "}
            {unlocked ? "Full resolution, ready to download" : "Preview, watermarked until paid"}
          </p>
        </div>
        {unlocked && all.length > 0 && <DownloadAllButton galleryId={gallery.id} label={`Download all (${all.length})`} />}
      </div>

      {!unlocked && (
        <div className="pg-lock">
          <div>
            <strong>Your gallery unlocks as soon as the invoice is paid.</strong>
            <p className="muted">
              You&apos;re seeing watermarked previews. After payment you&apos;ll get the full-resolution photos without the
              watermark, ready to download, and we&apos;ll email you.
            </p>
          </div>
          <div className="row">
            {(openInvoices ?? []).map((inv) => (
              <Link key={inv.id} className="button gold" href={`/pay/${inv.pay_token}`}>
                Pay {inv.number} · {formatMoney(inv.amount_cents, inv.currency)}
              </Link>
            ))}
          </div>
        </div>
      )}

      {!visible.length ? (
        <div className="card">
          <p className="muted">
            {all.length
              ? "Previews are still being prepared. Please check back shortly."
              : "Your photos haven't been uploaded yet. We'll email you when they're ready."}
          </p>
        </div>
      ) : (
        <div className={`pg-grid${unlocked ? "" : " locked"}`}>
          {visible.map((p) => {
            const path = unlocked ? p.thumb_path ?? p.preview_path : p.preview_path;
            const src = path ? signed[path] : null;
            const full = unlocked ? `/api/files/${p.id}?v=original` : `/api/files/${p.id}?v=preview`;
            return (
              <figure key={p.id} className="pg-item">
                <a href={full} target="_blank" rel="noopener noreferrer" title="Open larger">
                  {src ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={src} alt={p.filename} loading="lazy" />
                  ) : (
                    <div className="pg-noimg">No preview</div>
                  )}
                </a>
                <figcaption>
                  <span title={p.filename}>{p.filename}</span>
                  {unlocked && (
                    <a className="pg-dl" href={`/api/files/${p.id}?v=original&download=1`}>
                      Download
                    </a>
                  )}
                </figcaption>
              </figure>
            );
          })}
        </div>
      )}
      {!unlocked && visible.length < all.length && (
        <p className="muted pg-more">
          {all.length - visible.length} more photo{all.length - visible.length === 1 ? "" : "s"} will appear after payment.
        </p>
      )}
    </div>
  );
}
