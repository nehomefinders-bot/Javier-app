import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { requireAdmin } from "@/lib/auth";
import { formatMoney, stripeConfigured } from "@/lib/invoices";
import { createClient } from "@/lib/supabase/server";
import { newInvoice } from "./actions";
import { DemoBadge } from "@/components/DemoBadge";
import "./invoices.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Invoices – Javier Rosa Photography" };

interface Row {
  id: string;
  number: string;
  description: string | null;
  amount_cents: number;
  currency: string;
  status: string;
  due_date: string | null;
  sent_at: string | null;
  paid_at: string | null;
  created_at: string;
  is_demo?: boolean;
  customers: { id: string; full_name: string } | null;
  projects: { id: string; title: string } | null;
}

const FILTERS = [
  ["all", "All"],
  ["outstanding", "Outstanding"],
  ["overdue", "Overdue"],
  ["paid", "Paid"],
  ["draft", "Drafts"],
  ["void", "Void"],
] as const;

export default async function InvoicesPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; show?: string; project?: string }>;
}) {
  const session = await requireAdmin();
  const { error, show = "all", project } = await searchParams;
  const supabase = await createClient();

  const [{ data: invoices }, { data: projects }] = await Promise.all([
    supabase
      .from("invoices")
      .select("id, number, description, amount_cents, currency, status, due_date, sent_at, paid_at, created_at, is_demo, customers(id, full_name), projects(id, title)")
      .order("created_at", { ascending: false })
      .returns<Row[]>(),
    supabase
      .from("projects")
      .select("id, title, customers(full_name)")
      .order("created_at", { ascending: false })
      .returns<{ id: string; title: string; customers: { full_name: string } | null }[]>(),
  ]);

  const today = new Date().toISOString().slice(0, 10);
  const monthStart = today.slice(0, 7);
  const all = invoices ?? [];
  const isOverdue = (i: Row) => i.status === "sent" && !!i.due_date && i.due_date < today;
  const outstanding = all.filter((i) => i.status === "sent");
  const paidThisMonth = all.filter((i) => i.status === "paid" && (i.paid_at ?? "").slice(0, 7) === monthStart);
  const overdue = all.filter(isOverdue);
  const sum = (rows: Row[]) => rows.reduce((n, i) => n + i.amount_cents, 0);
  const currency = all[0]?.currency ?? "usd";

  const shown = all.filter((i) =>
    show === "outstanding" ? i.status === "sent"
    : show === "overdue" ? isOverdue(i)
    : show === "paid" ? i.status === "paid"
    : show === "draft" ? i.status === "draft"
    : show === "void" ? i.status === "void"
    : true,
  );

  return (
    <AppShell active="invoices" email={session.email}>
      <div className="hero">
        <div>
          <h1>Invoices</h1>
          <p>Bill clients, take card payments with Stripe, and unlock their photos when paid.</p>
        </div>
      </div>
      {error && <p className="alert alert-error">{error}</p>}
      {!stripeConfigured() && (
        <p className="alert alert-error">
          Card payments are off until <code>STRIPE_SECRET_KEY</code> is added in Vercel. You can still create invoices and record cash or check payments.
        </p>
      )}

      <div className="inv-stats">
        <div className="card">
          <span className="muted">Outstanding</span>
          <strong>{formatMoney(sum(outstanding), currency)}</strong>
          <small className="muted">{outstanding.length} unpaid</small>
        </div>
        <div className="card">
          <span className="muted">Overdue</span>
          <strong className={overdue.length ? "inv-red" : undefined}>{formatMoney(sum(overdue), currency)}</strong>
          <small className="muted">{overdue.length} past due</small>
        </div>
        <div className="card">
          <span className="muted">Paid this month</span>
          <strong className="inv-green">{formatMoney(sum(paidThisMonth), currency)}</strong>
          <small className="muted">{paidThisMonth.length} invoices</small>
        </div>
        <form action={newInvoice} className="card stack inv-new">
          <span className="muted">New invoice</span>
          <select name="project_id" required defaultValue={project ?? ""}>
            <option value="" disabled>
              Choose a project…
            </option>
            {(projects ?? []).map((p) => (
              <option key={p.id} value={p.id}>
                {p.customers?.full_name ?? "—"}: {p.title}
              </option>
            ))}
          </select>
          <button type="submit">Create invoice</button>
        </form>
      </div>

      <div className="inv-filters">
        {FILTERS.map(([key, label]) => (
          <Link key={key} href={key === "all" ? "/admin/invoices" : `/admin/invoices?show=${key}`} className={show === key ? "on" : undefined}>
            {label}
          </Link>
        ))}
      </div>

      {!shown.length ? (
        <p className="muted">{all.length ? "No invoices match this filter." : "No invoices yet. Pick a project above to create the first one."}</p>
      ) : (
        <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Invoice</th>
              <th>Client</th>
              <th>Project</th>
              <th>Amount</th>
              <th>Status</th>
              <th>Due</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((i) => (
              <tr key={i.id}>
                <td>
                  <Link href={`/admin/invoices/${i.id}`}>{i.number}</Link> <DemoBadge show={i.is_demo} />
                </td>
                <td>{i.customers ? <Link href={`/admin/customers/${i.customers.id}`}>{i.customers.full_name}</Link> : "—"}</td>
                <td>{i.projects?.title ?? "—"}</td>
                <td>{formatMoney(i.amount_cents, i.currency)}</td>
                <td>
                  <span className={`badge ${isOverdue(i) ? "overdue" : i.status}`}>{isOverdue(i) ? "overdue" : i.status}</span>
                </td>
                <td>{i.due_date ? new Date(`${i.due_date}T12:00:00`).toLocaleDateString("en-US") : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      )}
    </AppShell>
  );
}
