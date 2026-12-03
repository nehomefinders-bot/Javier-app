import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { Customer } from "@/lib/types";
import { DemoBadge } from "@/components/DemoBadge";

export default async function CustomersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const session = await requireAdmin();
  const { q = "" } = await searchParams;
  const supabase = await createClient();

  let query = supabase
    .from("customers")
    .select("id, full_name, email, phone, is_demo, created_at, projects(count)")
    .order("created_at", { ascending: false })
    .limit(200);

  const term = q.trim().replace(/[%,()]/g, " ");
  if (term) {
    query = query.or(`full_name.ilike.%${term}%,email.ilike.%${term}%,phone.ilike.%${term}%`);
  }

  const { data: customers } = await query.returns<(Customer & { projects: { count: number }[] })[]>();

  return (
    <AppShell active="clients" email={session.email}>
      <div className="hero">
        <div>
          <h1>Clients</h1>
          <p className="muted">{customers?.length ?? 0} shown</p>
        </div>
        <Link href="/admin/customers/new" className="button">+ New client</Link>
      </div>

      <form className="row" style={{ marginBottom: "1rem" }}>
        <input name="q" defaultValue={q} placeholder="Search name, email or phone" style={{ flex: 1, minWidth: 220 }} />
        <button type="submit" className="secondary">Search</button>
      </form>

      {!customers?.length ? (
        <p className="muted">{q ? "No customers match that search." : "No customers yet."}</p>
      ) : (
        <div className="table-wrap">
        <table>
          <thead>
            <tr><th>Name</th><th>Email</th><th>Phone</th><th>Projects</th><th>Added</th></tr>
          </thead>
          <tbody>
            {customers.map((c) => (
              <tr key={c.id}>
                <td><Link href={`/admin/customers/${c.id}`}>{c.full_name}</Link> <DemoBadge show={c.is_demo} /></td>
                <td>{c.email}</td>
                <td>{c.phone ?? "—"}</td>
                <td>{c.projects?.[0]?.count ?? 0}</td>
                <td>{new Date(c.created_at).toLocaleDateString("en-US")}</td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      )}
    </AppShell>
  );
}
