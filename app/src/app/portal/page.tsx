import { requireCustomer } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import Link from "next/link";
import { formatMoney } from "@/lib/invoices";
import type { Project } from "@/lib/types";

/**
 * Customer portal home. RLS limits every query here to the signed-in
 * customer's own records (drafts are never shown). Galleries come with A7.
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
