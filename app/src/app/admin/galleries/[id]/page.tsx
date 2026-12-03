import Link from "next/link";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { requireAdmin } from "@/lib/auth";
import { signThumbs } from "@/lib/galleries";
import { createClient } from "@/lib/supabase/server";
import type { Photo } from "@/lib/types";
import { toggleAccess } from "../actions";
import { formatBytes, statusLabel } from "../format";
import { GalleryManager, type GridPhoto } from "./GalleryManager";
import { DeliveryPanel } from "./DeliveryPanel";
import "../galleries.css";

export const dynamic = "force-dynamic";

interface GalleryDetail {
  id: string;
  title: string;
  delivery_status: string;
  access_granted: boolean;
  released_at: string | null;
  customers: { id: string; full_name: string; email: string } | null;
  projects: { id: string; title: string; property_address: string | null; status: string } | null;
}

export default async function GalleryPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const session = await requireAdmin();
  const { id } = await params;
  const { ok, error } = await searchParams;
  const supabase = await createClient();

  const { data: gallery } = await supabase
    .from("galleries")
    .select(
      "id, title, delivery_status, access_granted, released_at, customers(id, full_name, email), projects(id, title, property_address, status)",
    )
    .eq("id", id)
    .maybeSingle<GalleryDetail>();
  if (!gallery) notFound();

  const { data: photos } = await supabase
    .from("photos")
    .select("id, gallery_id, filename, original_path, preview_path, thumb_path, is_sample, status, size_bytes, width, height, sort_order, uploaded_at, created_at")
    .eq("gallery_id", id)
    .eq("status", "uploaded")
    .order("sort_order")
    .returns<Photo[]>();

  const thumbs = await signThumbs((photos ?? []).map((p) => p.thumb_path).filter(Boolean) as string[]);
  const grid: GridPhoto[] = (photos ?? []).map((p) => ({
    id: p.id,
    filename: p.filename,
    isSample: p.is_sample,
    sizeBytes: p.size_bytes ?? 0,
    width: p.width,
    height: p.height,
    thumbUrl: p.thumb_path ? thumbs[p.thumb_path] ?? null : null,
    hasPreview: Boolean(p.preview_path),
  }));
  const totalBytes = grid.reduce((n, p) => n + p.sizeBytes, 0);
  const samples = grid.filter((p) => p.isSample).length;
  const previews = grid.filter((p) => p.hasPreview).length;

  const flipAccess = toggleAccess.bind(null, gallery.id, !gallery.access_granted);

  return (
    <AppShell active="photos" email={session.email}>
      <p className="gl-back">
        <Link href="/admin/galleries">← Back to Photos</Link>
      </p>
      <div className="hero">
        <div>
          <h1>{gallery.title}</h1>
          <p>
            {gallery.customers ? (
              <Link href={`/admin/customers/${gallery.customers.id}`}>{gallery.customers.full_name}</Link>
            ) : (
              "—"
            )}
            {gallery.projects?.property_address ? ` · ${gallery.projects.property_address}` : ""}
          </p>
        </div>
        <div className="gl-badges">
          <div className="row">
            {gallery.projects && (
              <Link className="button secondary" href={`/admin/projects/${gallery.projects.id}`}>
                Edit project &amp; address
              </Link>
            )}
            {gallery.customers && (
              <Link className="button secondary" href={`/admin/customers/${gallery.customers.id}`}>
                Edit client info
              </Link>
            )}
          </div>
          <span className={`badge ${gallery.delivery_status}`}>{statusLabel(gallery.delivery_status)}</span>
          <span className="muted">
            {grid.length} photo{grid.length === 1 ? "" : "s"} · {formatBytes(totalBytes)} · {samples} sample
            {samples === 1 ? "" : "s"} · {previews} watermarked
          </span>
        </div>
      </div>

      {ok && <p className="alert alert-ok">{ok}</p>}
      {error && <p className="alert alert-error">{error}</p>}

      <DeliveryPanel
        galleryId={gallery.id}
        projectId={gallery.projects?.id ?? null}
        photoCount={grid.length}
        accessGranted={gallery.access_granted}
        customerName={gallery.customers?.full_name ?? "the client"}
        customerEmail={gallery.customers?.email ?? null}
      />

      <div className="card gl-access">
        <div>
          <strong>Client access</strong>
          <p className="muted">
            {gallery.access_granted
              ? `${gallery.customers?.full_name ?? "The client"} can open this gallery in their portal. Until the invoice is paid they only see watermarked previews.`
              : "Access removed. The client can't see this gallery at all."}
          </p>
        </div>
        <form action={flipAccess}>
          <button type="submit" className={gallery.access_granted ? "secondary" : undefined}>
            {gallery.access_granted ? "Remove access" : "Give access"}
          </button>
        </form>
      </div>

      <GalleryManager galleryId={gallery.id} photos={grid} />
    </AppShell>
  );
}
