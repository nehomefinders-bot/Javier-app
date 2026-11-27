import { requireCustomer } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { Project } from "@/lib/types";

/**
 * Customer portal home. RLS limits every query here to the signed-in
 * customer's own records. Galleries (A5/A7) and invoices (A6) are
 * added to this page in Week 2.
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

  return (
    <>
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
    </>
  );
}
