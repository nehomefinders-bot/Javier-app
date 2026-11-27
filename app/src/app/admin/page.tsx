import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { PROJECT_STATUSES } from "@/lib/types";

/**
 * Placeholder dashboard. A4 (Week 3) replaces this with the full
 * pipeline, receivables, upcoming appointments and activity overview.
 */
export default async function AdminHome() {
  const supabase = await createClient();

  const [{ count: customerCount }, { data: projects }] = await Promise.all([
    supabase.from("customers").select("id", { count: "exact", head: true }),
    supabase.from("projects").select("status"),
  ]);

  const byStatus = Object.fromEntries(PROJECT_STATUSES.map((s) => [s, 0])) as Record<string, number>;
  for (const p of projects ?? []) byStatus[p.status] = (byStatus[p.status] ?? 0) + 1;

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Dashboard</h1>
          <p className="muted">{customerCount ?? 0} customers</p>
        </div>
        <Link href="/admin/customers/new" className="button">New customer</Link>
      </div>

      <h2>Pipeline</h2>
      <div className="grid">
        {PROJECT_STATUSES.map((s) => (
          <div key={s} className="card">
            <div className="muted" style={{ textTransform: "capitalize" }}>{s}</div>
            <div style={{ fontSize: "1.8rem", fontWeight: 700 }}>{byStatus[s]}</div>
          </div>
        ))}
      </div>
    </>
  );
}
