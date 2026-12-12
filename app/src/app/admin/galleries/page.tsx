import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { DemoBadge } from "@/components/DemoBadge";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { openGallery } from "./actions";
import { SubmitButton } from "@/components/SubmitButton";
import { formatBytes, statusLabel } from "./format";
import "./galleries.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Photos – Javier Rosa Photography" };

interface GalleryListRow {
  id: string;
  title: string;
  delivery_status: string;
  access_granted: boolean;
  created_at: string;
  is_demo?: boolean;
  customers: { id: string; full_name: string } | null;
  projects: { id: string; title: string; property_address: string | null; status: string } | null;
}

interface ProjectRow {
  id: string;
  title: string;
  property_address: string | null;
  status: string;
  ready_for_upload: boolean;
  created_at: string;
  customers: { full_name: string } | null;
  galleries: { id: string }[] | { id: string } | null;
}

const hasGallery = (p: ProjectRow) =>
  Array.isArray(p.galleries) ? p.galleries.length > 0 : Boolean(p.galleries);

/** A5: Photos home. Upload queue + every gallery. */
export default async function GalleriesPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const session = await requireAdmin();
  const { error } = await searchParams;
  const supabase = await createClient();

  const [{ data: galleries }, { data: stats }, { data: projects }] = await Promise.all([
    supabase
      .from("galleries")
      .select("id, title, delivery_status, access_granted, created_at, is_demo, customers(id, full_name), projects(id, title, property_address, status)")
      .order("created_at", { ascending: false })
      .returns<GalleryListRow[]>(),
    supabase.from("gallery_stats").select("gallery_id, photo_count, sample_count, total_bytes, last_upload_at"),
    supabase
      .from("projects")
      .select("id, title, property_address, status, ready_for_upload, created_at, customers(full_name), galleries(id)")
      .order("created_at", { ascending: false })
      .returns<ProjectRow[]>(),
  ]);

  const statBy = new Map((stats ?? []).map((s) => [s.gallery_id as string, s]));

  // Upload queue: shoots marked done (Peter's "mark complete") or "shot",
  // whose photos aren't in yet.
  const queue = (projects ?? []).filter((p) => {
    if (!(p.ready_for_upload || p.status === "shot")) return false;
    const g = Array.isArray(p.galleries) ? p.galleries[0] : p.galleries;
    return !g || !(statBy.get(g.id)?.photo_count ?? 0);
  });
  const withoutGallery = (projects ?? []).filter((p) => !hasGallery(p));

  return (
    <AppShell active="photos" email={session.email}>
      <div className="hero">
        <div>
          <h1>Photos</h1>
          <p>Galleries for every client and job. Upload photos, pick invoice samples and control access.</p>
        </div>
      </div>
      {error && <p className="alert alert-error">{error}</p>}

      <div className="gl-top">
        <section className="card gl-queue">
          <h2>Ready for upload</h2>
          {queue.length === 0 ? (
            <p className="muted">
              Nothing waiting. Shoots appear here when they&apos;re marked complete.
            </p>
          ) : (
            <ul className="gl-queue-list">
              {queue.map((p) => (
                <li key={p.id}>
                  <div>
                    <strong>{p.title}</strong>
                    <span className="muted">
                      {p.customers?.full_name ?? "—"}
                      {p.property_address ? ` · ${p.property_address}` : ""}
                    </span>
                  </div>
                  <form action={openGallery}>
                    <input type="hidden" name="project_id" value={p.id} />
                    <SubmitButton>Upload photos</SubmitButton>
                  </form>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card gl-new">
          <h2>New gallery</h2>
          {withoutGallery.length === 0 ? (
            <p className="muted">
              Every project already has a gallery. Add a project on a{" "}
              <Link href="/admin/customers">client&apos;s profile</Link> first.
            </p>
          ) : (
            <form action={openGallery} className="stack">
              <label>
                Project
                <select name="project_id" required defaultValue="">
                  <option value="" disabled>
                    Choose a client&apos;s project…
                  </option>
                  {withoutGallery.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.customers?.full_name ?? "—"}: {p.title}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Gallery title (optional)
                <input name="title" maxLength={200} placeholder="Defaults to the project name" />
              </label>
              <div>
                <SubmitButton>Create gallery</SubmitButton>
              </div>
            </form>
          )}
        </section>
      </div>

      <h2>All galleries</h2>
      {!galleries?.length ? (
        <p className="muted">No galleries yet.</p>
      ) : (
        <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Gallery</th>
              <th>Client</th>
              <th>Photos</th>
              <th>Samples</th>
              <th>Size</th>
              <th>Status</th>
              <th>Delivered / Pending</th>
            </tr>
          </thead>
          <tbody>
            {galleries.map((g) => {
              const s = statBy.get(g.id);
              return (
                <tr key={g.id}>
                  <td>
                    <Link href={`/admin/galleries/${g.id}`}>{g.title}</Link> <DemoBadge show={g.is_demo} />
                    {g.projects?.property_address && <div className="muted gl-sub">{g.projects.property_address}</div>}
                  </td>
                  <td>
                    {g.customers ? <Link href={`/admin/customers/${g.customers.id}`}>{g.customers.full_name}</Link> : "—"}
                  </td>
                  <td>{s?.photo_count ?? 0}</td>
                  <td>{s?.sample_count ?? 0}</td>
                  <td>{formatBytes(Number(s?.total_bytes ?? 0))}</td>
                  <td>
                    <span className={`badge ${g.delivery_status}`}>{statusLabel(g.delivery_status)}</span>
                  </td>
                  <td>{g.access_granted ? "Allowed" : <span className="gl-off">Removed</span>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        </div>
      )}
    </AppShell>
  );
}
