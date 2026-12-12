import Link from "next/link";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { ConfirmSubmit } from "@/components/ConfirmSubmit";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PROJECT_STATUSES } from "@/lib/types";
import { openGallery } from "../../galleries/actions";
import { deleteProject, updateProject } from "../actions";
import { newInvoice } from "../../invoices/actions";
import { formatMoney } from "@/lib/invoices";
import { formatDuration } from "@/lib/job-time";

export const dynamic = "force-dynamic";
export const metadata = { title: "Edit project – Javier Rosa Photography" };

interface ProjectDetail {
  id: string;
  title: string;
  property_address: string | null;
  status: string;
  created_at: string;
  source: string;
  estimated_minutes: number | null;
  property_details: {
    property_type?: string | null;
    sqft?: number | null;
    bedrooms?: number | null;
    bathrooms?: number | null;
    occupancy?: string | null;
    addons?: string[];
    preferred_dates?: string | null;
    services?: string[];
    partner_name?: string | null;
    event_date?: string | null;
    venue?: string | null;
    guest_count?: string | null;
    access_notes?: string | null;
    notes?: string | null;
    estimate_lines?: { label: string; minutes: number }[];
  } | null;
  services: { name: string } | null;
  customers: { id: string; full_name: string; email: string; phone: string | null } | null;
  galleries: { id: string }[] | { id: string } | null;
}

const STATUS_HELP: Record<string, string> = {
  booked: "Booked",
  shot: "Shot (ready for upload)",
  uploaded: "Uploaded",
  invoiced: "Invoiced",
  paid: "Paid",
  delivered: "Delivered",
};

export default async function ProjectPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string; error?: string }>;
}) {
  const session = await requireAdmin();
  const { id } = await params;
  const { saved, error } = await searchParams;
  const supabase = await createClient();

  const { data: project } = await supabase
    .from("projects")
    .select("id, title, property_address, status, created_at, source, estimated_minutes, property_details, services(name), customers(id, full_name, email, phone), galleries(id)")
    .eq("id", id)
    .maybeSingle<ProjectDetail>();
  if (!project) notFound();

  const gallery = Array.isArray(project.galleries) ? project.galleries[0] : project.galleries;
  const { data: addresses } = project.customers
    ? await supabase.from("customer_addresses").select("address").eq("customer_id", project.customers.id).order("created_at")
    : { data: [] };

  const { data: invoices } = await supabase
    .from("invoices")
    .select("id, number, amount_cents, currency, status")
    .eq("project_id", project.id)
    .order("created_at", { ascending: false });

  let photoCount = 0;
  if (gallery) {
    const { data: stat } = await supabase.from("gallery_stats").select("photo_count").eq("gallery_id", gallery.id).maybeSingle();
    photoCount = stat?.photo_count ?? 0;
  }

  const save = updateProject.bind(null, project.id);
  const remove = deleteProject.bind(null, project.id);

  return (
    <AppShell active="clients" email={session.email}>
      <p style={{ marginBottom: 6, fontSize: 13 }}>
        {project.customers ? (
          <Link href={`/admin/customers/${project.customers.id}`}>← Back to {project.customers.full_name}</Link>
        ) : (
          <Link href="/admin/customers">← Back to clients</Link>
        )}
      </p>
      <div className="hero">
        <div>
          <h1>Edit project</h1>
          <p>
            Created {new Date(project.created_at).toLocaleDateString("en-US")}
          </p>
        </div>
      </div>

      {error && <p className="alert alert-error">{error}</p>}
      {saved && <p className="alert alert-ok">Project saved.</p>}

      <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 320px), 1fr))", alignItems: "start" }}>
        <form action={save} className="card stack">
          <h2 style={{ marginTop: 0 }}>Project details</h2>
          <label>
            Project name
            <input name="title" defaultValue={project.title} required maxLength={200} />
          </label>
          <label>
            Property address
            <input
              name="property_address"
              defaultValue={project.property_address ?? ""}
              list="client-addresses"
              placeholder="123 Main St, Taunton MA 02780"
              maxLength={500}
            />
            <datalist id="client-addresses">
              {(addresses ?? []).map((a) => (
                <option key={a.address} value={a.address} />
              ))}
            </datalist>
          </label>
          <label>
            Status
            <select name="status" defaultValue={project.status}>
              {PROJECT_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {STATUS_HELP[s]}
                </option>
              ))}
            </select>
          </label>
          <div>
            <button type="submit">Save project</button>
          </div>
        </form>

        <div className="stack">
          <div className="card stack">
            <h2 style={{ marginTop: 0 }}>Client</h2>
            {project.customers ? (
              <>
                <div>
                  <strong>{project.customers.full_name}</strong>
                  <div className="muted">{project.customers.email}</div>
                  {project.customers.phone && <div className="muted">{project.customers.phone}</div>}
                </div>
                <div>
                  <Link className="button secondary" href={`/admin/customers/${project.customers.id}`}>
                    Edit client info
                  </Link>
                </div>
              </>
            ) : (
              <p className="muted">No client.</p>
            )}
          </div>

          <div className="card stack">
            <h2 style={{ marginTop: 0 }}>Gallery</h2>
            {gallery ? (
              <>
                <p className="muted">
                  {photoCount} photo{photoCount === 1 ? "" : "s"}
                </p>
                <div>
                  <Link className="button secondary" href={`/admin/galleries/${gallery.id}`}>
                    Open gallery
                  </Link>
                </div>
              </>
            ) : (
              <form action={openGallery}>
                <input type="hidden" name="project_id" value={project.id} />
                <button type="submit" className="secondary">Create gallery</button>
              </form>
            )}
          </div>
        </div>
      </div>

      {(project.estimated_minutes || project.property_details) && (
        <>
          <h2>Job details{project.source === "intake" ? " (from the client's booking form)" : ""}</h2>
          <div className="card">
            <dl className="kv">
              {project.property_details?.services?.length ? (<><dt>Planning</dt><dd>{project.property_details.services.join(" + ")}</dd></>)
                : project.services?.name ? (<><dt>Service</dt><dd>{project.services.name}</dd></>) : null}
              {project.property_details?.partner_name && (<><dt>Partner</dt><dd>{project.property_details.partner_name}</dd></>)}
              {project.property_details?.event_date && (<><dt>Event date</dt><dd>{new Date(`${project.property_details.event_date}T12:00:00`).toLocaleDateString("en-US", { dateStyle: "long" })}</dd></>)}
              {project.property_details?.venue && (<><dt>Venue / location</dt><dd>{project.property_details.venue}</dd></>)}
              {project.property_details?.guest_count && (<><dt>Guests</dt><dd>{project.property_details.guest_count}</dd></>)}
              {project.estimated_minutes ? (<><dt>Estimated time</dt><dd><strong>{formatDuration(project.estimated_minutes)}</strong> on site</dd></>) : null}
              {project.property_details?.property_type && (<><dt>Property type</dt><dd>{project.property_details.property_type}</dd></>)}
              {project.property_details?.sqft ? (<><dt>Size</dt><dd>
                {Number(project.property_details.sqft).toLocaleString("en-US")} sq ft
                {project.property_details.bedrooms ? ` · ${project.property_details.bedrooms} bd` : ""}
                {project.property_details.bathrooms ? ` · ${project.property_details.bathrooms} ba` : ""}
              </dd></>) : null}
              {project.property_details?.occupancy && (<><dt>Property is</dt><dd>{project.property_details.occupancy}</dd></>)}
              {project.property_details?.addons?.length ? (<><dt>Add-ons</dt><dd>{project.property_details.addons.join(", ")}</dd></>) : null}
              {project.property_details?.preferred_dates && !project.property_details?.event_date && (<><dt>Preferred dates</dt><dd>{project.property_details.preferred_dates}</dd></>)}
              {project.property_details?.access_notes && (<><dt>Access</dt><dd style={{ whiteSpace: "pre-line" }}>{project.property_details.access_notes}</dd></>)}
              {project.property_details?.notes && (<><dt>Their plans</dt><dd style={{ whiteSpace: "pre-line" }}>{project.property_details.notes}</dd></>)}
            </dl>
            {project.property_details?.estimate_lines?.length ? (
              <p className="muted" style={{ fontSize: 12.5, marginTop: 10 }}>
                Time breakdown: {project.property_details.estimate_lines.map((l) => `${l.label} ${l.minutes} min`).join(" + ")}
              </p>
            ) : null}
          </div>
        </>
      )}

      <h2>Invoices</h2>
      <div className="card stack">
        {invoices?.length ? (
          <ul className="addr-list">
            {invoices.map((i) => (
              <li key={i.id} style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
                <Link href={`/admin/invoices/${i.id}`}>{i.number}</Link>
                <span>
                  {formatMoney(i.amount_cents, i.currency)} <span className={`badge ${i.status}`}>{i.status}</span>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">No invoices yet.</p>
        )}
        <form action={newInvoice}>
          <input type="hidden" name="project_id" value={project.id} />
          <button type="submit" className="secondary">Create invoice</button>
        </form>
      </div>

      <h2>Danger zone</h2>
      <form action={remove}>
        <ConfirmSubmit
          message={`Delete "${project.title}"${photoCount ? ` and its ${photoCount} photos` : ""}? This can't be undone.`}
        >
          Delete project{photoCount ? ` and ${photoCount} photos` : ""}
        </ConfirmSubmit>
      </form>
    </AppShell>
  );
}
