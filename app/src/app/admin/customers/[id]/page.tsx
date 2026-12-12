import Link from "next/link";
import { notFound } from "next/navigation";
import { SubmitButton } from "@/components/SubmitButton";
import { SavedToast } from "@/components/Toast";
import { AppShell } from "@/components/AppShell";
import { DemoBadge } from "@/components/DemoBadge";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { Customer, Gallery, Invoice, Project } from "@/lib/types";
import { ConfirmSubmit } from "@/components/ConfirmSubmit";
import { addAddress, createProject, deleteAddress, deleteCustomer, updateAddress, updateCustomer } from "../actions";
import { openGallery } from "../../galleries/actions";

const money = (cents: number, currency = "usd") =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: currency.toUpperCase() }).format(cents / 100);

export default async function CustomerProfilePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; saved?: string }>;
}) {
  const session = await requireAdmin();
  const { id } = await params;
  const { error, saved } = await searchParams;
  const supabase = await createClient();

  const { data: customer } = await supabase
    .from("customers")
    .select("id, full_name, email, phone, notes, is_demo, created_at")
    .eq("id", id)
    .maybeSingle<Customer>();
  if (!customer) notFound();

  const [{ data: addresses }, { data: projects }, { data: invoices }, { data: galleries }, { data: login }] =
    await Promise.all([
      supabase.from("customer_addresses").select("id, address").eq("customer_id", id).order("created_at"),
      supabase
        .from("projects")
        .select("id, title, property_address, status, appointment_id, created_at, estimated_minutes")
        .eq("customer_id", id)
        .order("created_at", { ascending: false })
        .returns<Project[]>(),
      supabase
        .from("invoices")
        .select("id, number, amount_cents, currency, status, due_date, created_at")
        .eq("customer_id", id)
        .order("created_at", { ascending: false })
        .returns<Invoice[]>(),
      supabase
        .from("galleries")
        .select("id, project_id, title, delivery_status, access_granted, released_at")
        .eq("customer_id", id)
        .returns<Gallery[]>(),
      supabase.from("profiles").select("id").eq("customer_id", id).limit(1),
    ]);

  const update = updateCustomer.bind(null, id);
  const addAddr = addAddress.bind(null, id);
  const addProject = createProject.bind(null, id);
  const remove = deleteCustomer.bind(null, id);

  return (
    <AppShell active="clients" email={session.email}>
      <SavedToast message="Client saved." />
      <div className="hero">
        <div>
          <h1>{customer.full_name} <DemoBadge show={customer.is_demo} /></h1>
          <p className="muted">
            Client since {new Date(customer.created_at).toLocaleDateString("en-US")} ·{" "}
            {login?.length ? "Has portal login" : "No portal login yet"}
          </p>
        </div>
        <Link href="/admin/customers">← Back to clients</Link>
      </div>

      {error && <p className="alert alert-error">{error}</p>}
      {saved && <p className="alert">Saved.</p>}

      <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 320px), 1fr))" }}>
        <form action={update} className="card stack">
          <h2 style={{ marginTop: 0 }}>Contact info</h2>
          <label>Full name<input name="full_name" defaultValue={customer.full_name} required /></label>
          <label>Email (optional)<input name="email" type="email" defaultValue={customer.email ?? ""} /></label>
          <label>Phone<input name="phone" type="tel" defaultValue={customer.phone ?? ""} /></label>
          <label>Notes<textarea name="notes" defaultValue={customer.notes ?? ""} /></label>
          <div><button type="submit">Save changes</button></div>
        </form>

        <div className="card stack">
          <h2 style={{ marginTop: 0 }}>Property / project addresses</h2>
          {addresses?.length ? (
            <ul className="addr-list">
              {addresses.map((a) => (
                <li key={a.id} className="addr-item">
                  <details>
                    <summary>
                      <span>{a.address}</span>
                      <span className="addr-edit">Edit</span>
                    </summary>
                    <div className="addr-forms">
                      <form action={updateAddress.bind(null, id, a.id)} className="row">
                        <input name="address" defaultValue={a.address} required style={{ flex: 1 }} />
                        <SubmitButton>Save</SubmitButton>
                      </form>
                      <form action={deleteAddress.bind(null, id, a.id)}>
                        <ConfirmSubmit message={`Remove "${a.address}" from this client?`} className="link-danger">
                          Remove address
                        </ConfirmSubmit>
                      </form>
                    </div>
                  </details>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted" style={{ margin: 0 }}>No addresses yet.</p>
          )}
          <form action={addAddr} className="row">
            <input name="address" placeholder="Add an address" style={{ flex: 1 }} />
            <button type="submit" className="secondary">Add</button>
          </form>
        </div>
      </div>

      <h2>Projects and assignments</h2>
      {projects?.length ? (
        <div className="table-wrap">
        <table>
          <thead><tr><th>Project</th><th>Address</th><th>Status</th><th>Gallery</th><th>Created</th><th></th></tr></thead>
          <tbody>
            {projects.map((p) => {
              const g = galleries?.find((x) => x.project_id === p.id);
              return (
                <tr key={p.id}>
                  <td><Link href={`/admin/projects/${p.id}`}>{p.title}</Link></td>
                  <td>{p.property_address ?? "—"}</td>
                  <td><span className={`badge ${p.status}`}>{p.status}</span></td>
                  <td>
                    {g ? (
                      <Link href={`/admin/galleries/${g.id}`}>
                        <span className={`badge ${g.delivery_status}`}>
                          {g.delivery_status.replace("_", " ")}{g.access_granted ? "" : " (access removed)"}
                        </span>{" "}
                        Open
                      </Link>
                    ) : (
                      <form action={openGallery}>
                        <input type="hidden" name="project_id" value={p.id} />
                        <button type="submit" className="secondary">Create gallery</button>
                      </form>
                    )}
                  </td>
                  <td>{new Date(p.created_at).toLocaleDateString("en-US")}</td>
                  <td><Link href={`/admin/projects/${p.id}`}>Edit</Link></td>
                </tr>
              );
            })}
          </tbody>
        </table>
        </div>
      ) : (
        <p className="muted">No projects yet.</p>
      )}
      <form action={addProject} className="row" style={{ marginTop: "0.75rem" }}>
        <input name="title" placeholder="Project title, e.g. Listing photos" required style={{ flex: 1, minWidth: 200 }} />
        <input name="property_address" placeholder="Property address" style={{ flex: 1, minWidth: 200 }} />
        <button type="submit" className="secondary">Add project</button>
      </form>

      <h2>Appointment history</h2>
      {/* Handoff 2: filled from Peter's appointments feed once P6 is ready */}
      <p className="muted">Shows here once Peter&apos;s appointments feed is connected.</p>

      <h2>Invoices and payments</h2>
      {invoices?.length ? (
        <div className="table-wrap">
        <table>
          <thead><tr><th>Invoice</th><th>Client</th><th>Amount</th><th>Status</th><th>Due</th></tr></thead>
          <tbody>
            {invoices.map((i) => (
              <tr key={i.id}>
                <td><Link href={`/admin/invoices/${i.id}`}>{i.number}</Link></td>
                <td>{customer.full_name}</td>
                <td>{money(i.amount_cents, i.currency)}</td>
                <td><span className={`badge ${i.status}`}>{i.status.replace("_", " ")}</span></td>
                <td>{i.due_date ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      ) : (
        <p className="muted">No invoices yet.</p>
      )}

      <h2>Danger zone</h2>
      <form action={remove}>
        <ConfirmSubmit
          message={`Delete ${customer.full_name}, all their projects, galleries and photos? This can't be undone.`}
        >
          Delete client and all their projects
        </ConfirmSubmit>
      </form>
    </AppShell>
  );
}
