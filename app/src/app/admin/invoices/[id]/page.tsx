import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { ConfirmSubmit } from "@/components/ConfirmSubmit";
import { CopyLink } from "@/components/CopyLink";
import { requireAdmin } from "@/lib/auth";
import { formatMoney, stripeConfigured } from "@/lib/invoices";
import { createClient } from "@/lib/supabase/server";
import {
  deleteInvoiceAction,
  markPaidAction,
  sendInvoiceAction,
  voidInvoiceAction,
} from "../actions";
import { InvoiceEditor, type EditorItem } from "./InvoiceEditor";
import "../invoices.css";

export const dynamic = "force-dynamic";

interface InvoiceDetail {
  id: string;
  number: string;
  description: string | null;
  notes: string | null;
  amount_cents: number;
  currency: string;
  status: string;
  due_date: string | null;
  sent_at: string | null;
  paid_at: string | null;
  pay_token: string;
  created_at: string;
  customers: { id: string; full_name: string; email: string } | null;
  projects: { id: string; title: string; property_address: string | null } | null;
}

const SAVED: Record<string, string> = {
  sent: "Invoice sent. Copy the payment link below and send it to your client.",
  paid: "Payment recorded. The invoice is paid and the client's gallery is unlocked.",
  void: "Invoice voided.",
};

const METHOD: Record<string, string> = {
  stripe: "Card (Stripe)",
  cash: "Cash",
  check: "Check",
  bank_transfer: "Bank transfer",
  other: "Other",
};

export default async function InvoicePage({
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

  const { data: inv } = await supabase
    .from("invoices")
    .select(
      "id, number, description, notes, amount_cents, currency, status, due_date, sent_at, paid_at, pay_token, created_at, customers(id, full_name, email), projects(id, title, property_address)",
    )
    .eq("id", id)
    .maybeSingle<InvoiceDetail>();
  if (!inv) notFound();

  const [{ data: items }, { data: payments }, { data: bal }] = await Promise.all([
    supabase
      .from("invoice_items")
      .select("description, quantity, unit_amount_cents")
      .eq("invoice_id", id)
      .order("sort_order"),
    supabase
      .from("payments")
      .select("id, amount_cents, status, method, note, created_at")
      .eq("invoice_id", id)
      .order("created_at", { ascending: false }),
    supabase.from("invoice_balances").select("paid_cents, balance_cents").eq("invoice_id", id).maybeSingle(),
  ]);

  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const origin = host ? `${h.get("x-forwarded-proto") ?? "https"}://${host}` : process.env.NEXT_PUBLIC_SITE_URL ?? "";
  const payUrl = `${origin}/pay/${inv.pay_token}`;

  const paidCents = bal?.paid_cents ?? 0;
  const balance = bal?.balance_cents ?? inv.amount_cents;
  const editable = inv.status === "draft" || (inv.status === "sent" && paidCents === 0);
  const overdue = inv.status === "sent" && inv.due_date && inv.due_date < new Date().toISOString().slice(0, 10);

  return (
    <AppShell active="invoices" email={session.email}>
      <p style={{ marginBottom: 6, fontSize: 13 }}>
        <Link href="/admin/invoices">← Back to invoices</Link>
      </p>
      <div className="hero">
        <div>
          <h1>Invoice {inv.number}</h1>
          <p>
            {inv.customers ? <Link href={`/admin/customers/${inv.customers.id}`}>{inv.customers.full_name}</Link> : "—"}
            {inv.projects ? (
              <>
                {" · "}
                <Link href={`/admin/projects/${inv.projects.id}`}>{inv.projects.title}</Link>
              </>
            ) : null}
          </p>
        </div>
        <div className="inv-status">
          <span className={`badge ${overdue ? "overdue" : inv.status}`}>{overdue ? "Overdue" : inv.status}</span>
          <strong>{formatMoney(inv.amount_cents, inv.currency)}</strong>
        </div>
      </div>

      {error && <p className="alert alert-error">{error}</p>}
      {saved && SAVED[saved] && <p className="alert alert-ok">{SAVED[saved]}</p>}

      <div className="inv-layout">
        <InvoiceEditor
          invoiceId={inv.id}
          items={(items ?? []) as EditorItem[]}
          description={inv.description}
          dueDate={inv.due_date}
          notes={inv.notes}
          currency={inv.currency}
          editable={editable}
        />

        <aside className="stack">
          {inv.status === "draft" && (
            <div className="card stack">
              <h2 className="inv-h">Send</h2>
              <p className="muted">
                Save your line items first. Sending locks the gallery until this invoice is paid in full.
              </p>
              <form action={sendInvoiceAction.bind(null, inv.id)}>
                <button type="submit" disabled={inv.amount_cents <= 0}>
                  Send invoice ({formatMoney(inv.amount_cents, inv.currency)})
                </button>
              </form>
              <form action={deleteInvoiceAction.bind(null, inv.id)}>
                <ConfirmSubmit message={`Delete draft ${inv.number}?`} className="link-danger">
                  Delete draft
                </ConfirmSubmit>
              </form>
            </div>
          )}

          {inv.status === "sent" && (
            <>
              <div className="card stack">
                <h2 className="inv-h">Payment link</h2>
                <p className="muted">
                  Send this to {inv.customers?.full_name ?? "the client"}. They can pay {formatMoney(balance, inv.currency)} by card, with no login needed.
                </p>
                <CopyLink url={payUrl} />
                <a className="button secondary" href={payUrl} target="_blank" rel="noopener noreferrer">
                  Open payment page
                </a>
                {!stripeConfigured() && (
                  <p className="alert alert-error">
                    Card payments aren&apos;t switched on yet: STRIPE_SECRET_KEY is missing in Vercel.
                  </p>
                )}
              </div>

              <div className="card stack">
                <h2 className="inv-h">Paid another way?</h2>
                <form action={markPaidAction.bind(null, inv.id)} className="stack">
                  <label>
                    Payment method
                    <select name="method" defaultValue="cash">
                      <option value="cash">Cash</option>
                      <option value="check">Check</option>
                      <option value="bank_transfer">Bank transfer</option>
                      <option value="other">Other</option>
                    </select>
                  </label>
                  <label>
                    Note (optional)
                    <input name="note" placeholder="e.g. Check #1042" maxLength={300} />
                  </label>
                  <div>
                    <ConfirmSubmit
                      message={`Mark ${inv.number} as paid in full (${formatMoney(balance, inv.currency)})? This unlocks the client's photos.`}
                      className="secondary"
                    >
                      Mark paid in full
                    </ConfirmSubmit>
                  </div>
                </form>
              </div>

              <form action={voidInvoiceAction.bind(null, inv.id)}>
                <ConfirmSubmit message={`Void ${inv.number}? The client won't be able to pay it.`} className="link-danger">
                  Void invoice
                </ConfirmSubmit>
              </form>
            </>
          )}

          {inv.status === "paid" && (
            <div className="card stack">
              <h2 className="inv-h">Paid</h2>
              <p>
                Paid in full{inv.paid_at ? ` on ${new Date(inv.paid_at).toLocaleDateString("en-US", { dateStyle: "medium" })}` : ""}.
                The client&apos;s photos are unlocked.
              </p>
            </div>
          )}

          {inv.status === "void" && (
            <div className="card">
              <h2 className="inv-h">Void</h2>
              <p className="muted">This invoice was voided and can&apos;t be paid.</p>
            </div>
          )}

          <div className="card stack">
            <h2 className="inv-h">Payments</h2>
            {!payments?.length ? (
              <p className="muted">No payments yet.</p>
            ) : (
              <ul className="inv-payments">
                {payments.map((p) => (
                  <li key={p.id}>
                    <div>
                      <strong>{formatMoney(p.amount_cents, inv.currency)}</strong> · {METHOD[p.method] ?? p.method}
                      {p.note && <div className="muted">{p.note}</div>}
                    </div>
                    <div className="inv-pay-right">
                      <span className={`badge ${p.status === "succeeded" ? "paid" : p.status}`}>{p.status}</span>
                      <span className="muted">{new Date(p.created_at).toLocaleDateString("en-US")}</span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>
      </div>
    </AppShell>
  );
}
