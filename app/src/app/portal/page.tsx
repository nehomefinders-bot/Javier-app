import { requireCustomer } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import Link from "next/link";
import { formatMoney } from "@/lib/invoices";
import type { Project } from "@/lib/types";
import { isGalleryUnlocked } from "@/lib/access";
import { signThumbs } from "@/lib/galleries";
import "./portal.css";

export const dynamic = "force-dynamic";

/**
 * Customer portal home. RLS limits every query here to the signed-in
 * customer's own records (drafts are never shown).
 */
export default async function PortalHome() {
  const session = await requireCustomer();

  if (!session.profile.customer_id) {
    return (
      <div className="card">
        <h1>Welcome</h1>
        <p className="muted">
          We couldn&apos;t find any projects for {session.email} yet. If you booked with a different
          email, sign in with that one.
        </p>
      </div>
    );
  }

  const supabase = await createClient();
  const { data: projects } = await supabase
    .from("projects")
    .select("id, title, property_address, status, created_at")
    .order("created_at", { ascending: false })
    .returns<Project[]>();

  const { data: invoices } = await supabase
    .from("invoices")
    .select("id, number, description, amount_cents, currency, status, due_date, pay_token")
    .neq("status", "void")
    .order("created_at", { ascending: false });

  // A7: galleries with a cover photo. Locked -> watermarked preview, unlocked -> clean thumbnail.
  const { data: galleryRows } = await supabase
    .from("galleries")
    .select("id, title, delivery_status, created_at, photos(id, preview_path, thumb_path, status, sort_order)")
    .order("created_at", { ascending: false })
    .returns<{
      id: string;
      title: string;
      delivery_status: string;
      photos: { id: string; preview_path: string | null; thumb_path: string | null; status: string; sort_order: number }[];
    }[]>();
  const galleries = await Promise.all(
    (galleryRows ?? []).map(async (g) => {
      const photos = (g.photos ?? []).filter((p) => p.status === "uploaded").sort((a, b) => a.sort_order - b.sort_order);
      const unlocked = photos.length ? await isGalleryUnlocked(g.id) : false;
      const cover = unlocked
        ? photos.find((p) => p.thumb_path)?.thumb_path ?? null
        : photos.find((p) => p.preview_path)?.preview_path ?? null;
      return { id: g.id, title: g.title, count: photos.length, unlocked, downloaded: g.delivery_status === "downloaded", cover };
    }),
  );
  const covers = await signThumbs(galleries.map((g) => g.cover).filter(Boolean) as string[], 1800);

  return (
    <>
      {galleries.some((g) => g.count > 0) && (
        <>
          <h1>Your galleries</h1>
          <div className="pg-cards">
            {galleries
              .filter((g) => g.count > 0)
              .map((g) => (
                <Link key={g.id} className="pg-card" href={`/portal/galleries/${g.id}`}>
                  {g.cover && covers[g.cover] ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={covers[g.cover]} alt="" loading="lazy" />
                  ) : (
                    <div className="pg-noimg">{g.count} photos</div>
                  )}
                  <div className="pg-card-body">
                    <div>
                      <strong>{g.title}</strong>
                      <div className="muted">{g.count} photo{g.count === 1 ? "" : "s"}</div>
                    </div>
                    <span className={`badge ${g.unlocked ? "released" : "locked"}`}>
                      {g.unlocked ? (g.downloaded ? "Downloaded" : "Ready") : "Locked"}
                    </span>
                  </div>
                </Link>
              ))}
          </div>
        </>
      )}

      <h1>Your projects</h1>
      {!projects?.length ? (
        <p className="muted">No projects yet.</p>
      ) : (
        <table>
          <thead>
            <tr><th>Project</th><th>Address</th><th>Status</th></tr>
          </thead>
          <tbody>
            {projects.map((p) => (
              <tr key={p.id}>
                <td>{p.title}</td>
                <td>{p.property_address ?? "—"}</td>
                <td><span className={`badge ${p.status}`}>{p.status}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <h2>Your invoices</h2>
      {!invoices?.length ? (
        <p className="muted">No invoices yet.</p>
      ) : (
        <table>
          <thead>
            <tr><th>Invoice</th><th>For</th><th>Amount</th><th>Status</th><th></th></tr>
          </thead>
          <tbody>
            {invoices.map((i) => (
              <tr key={i.id}>
                <td>{i.number}</td>
                <td>{i.description ?? "—"}</td>
                <td>{formatMoney(i.amount_cents, i.currency)}</td>
                <td><span className={`badge ${i.status}`}>{i.status === "sent" ? "due" : i.status}</span></td>
                <td>
                  <Link className={i.status === "sent" ? "button" : "button secondary"} href={`/pay/${i.pay_token}`}>
                    {i.status === "sent" ? "Pay now" : "View"}
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
