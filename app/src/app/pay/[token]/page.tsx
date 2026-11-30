/* eslint-disable @next/next/no-img-element */
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { addressLines, EMPTY_PROFILE, type BusinessProfile } from "@/lib/business-profile";
import { checkoutUrlForToken, formatMoney, getBalanceCents, getInvoiceByToken, sampleUrlsForProject } from "@/lib/invoices";
import { createAdminClient } from "@/lib/supabase/admin";
import "./pay.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Invoice", robots: { index: false, follow: false } };

/** Starts Stripe Checkout for this invoice and sends the client there. */
async function payNow(token: string) {
  "use server";
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const origin = host ? `${h.get("x-forwarded-proto") ?? "https"}://${host}` : process.env.NEXT_PUBLIC_SITE_URL!;
  let url: string;
  try {
    url = await checkoutUrlForToken(token, origin);
  } catch (e) {
    const err = e as Error & { type?: string; code?: string; statusCode?: number };
    console.error("pay: checkout failed", { type: err.type, code: err.code, status: err.statusCode, message: err.message });
    // Stripe auth/config problems shouldn't show raw API text to clients
    const msg =
      err.type === "StripeAuthenticationError" || err.type === "StripePermissionError"
        ? "Online payment isn't available right now. Please contact us."
        : err.message;
    redirect(`/pay/${token}?error=${encodeURIComponent(msg)}`);
  }
  redirect(url);
}

/**
 * Public invoice + payment page. Anyone with the secret link can view and
 * pay this one invoice; nothing else is exposed.
 */
export default async function PayPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ paid?: string; error?: string }>;
}) {
  const { token } = await params;
  const { paid, error } = await searchParams;
  const inv = await getInvoiceByToken(token);
  if (!inv || inv.status === "draft") notFound();

  const db = createAdminClient();
  const [{ data: profileRow }, { data: items }, { data: customer }, { data: project }, balance, samples] =
    await Promise.all([
      db.from("business_profile").select("*").eq("id", true).maybeSingle<BusinessProfile>(),
      db.from("invoice_items").select("description, quantity, unit_amount_cents").eq("invoice_id", inv.id).order("sort_order"),
      db.from("customers").select("full_name, email").eq("id", inv.customer_id).maybeSingle(),
      db.from("projects").select("title, property_address").eq("id", inv.project_id).maybeSingle(),
      getBalanceCents(inv.id),
      sampleUrlsForProject(inv.project_id),
    ]);
  const biz = profileRow ?? EMPTY_PROFILE;
  const money = (c: number) => formatMoney(c, inv.currency);
  const confirming = paid === "1" && inv.status === "sent";
  const due = inv.due_date ? new Date(`${inv.due_date}T12:00:00`).toLocaleDateString("en-US", { dateStyle: "long" }) : null;

  return (
    <main className="pay-wrap">
      {confirming && <meta httpEquiv="refresh" content="4" />}
      <article className="pay-card">
        <header className="pay-head">
          <div className="pay-biz">
            {biz.logo_url && <img src={biz.logo_url} alt={biz.friendly_name} className="pay-logo" />}
            <div>
              <strong>{biz.legal_name || biz.friendly_name}</strong>
              {addressLines(biz).map((l) => (
                <div key={l}>{l}</div>
              ))}
              {biz.email && <div>{biz.email}</div>}
              {biz.phone && <div>{biz.phone}</div>}
            </div>
          </div>
          <div className="pay-title">
            <h1>INVOICE</h1>
            <div>{inv.number}</div>
            {inv.sent_at && <div>Issued {new Date(inv.sent_at).toLocaleDateString("en-US", { dateStyle: "long" })}</div>}
            {due && inv.status === "sent" && <div>Due {due}</div>}
          </div>
        </header>

        <section className="pay-to">
          <div>
            <span className="pay-label">Bill to</span>
            <strong>{customer?.full_name}</strong>
            <div>{customer?.email}</div>
          </div>
          {(project?.title || project?.property_address) && (
            <div>
              <span className="pay-label">Project</span>
              <strong>{inv.description || project?.title}</strong>
              {project?.property_address && <div>{project.property_address}</div>}
            </div>
          )}
        </section>

        <table className="pay-items">
          <thead>
            <tr>
              <th>Description</th>
              <th className="num">Qty</th>
              <th className="num">Price</th>
              <th className="num">Amount</th>
            </tr>
          </thead>
          <tbody>
            {(items ?? []).map((it, i) => (
              <tr key={i}>
                <td>{it.description}</td>
                <td className="num">{Number(it.quantity)}</td>
                <td className="num">{money(it.unit_amount_cents)}</td>
                <td className="num">{money(Math.round(Number(it.quantity) * it.unit_amount_cents))}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={3} className="num">Total</td>
              <td className="num">{money(inv.amount_cents)}</td>
            </tr>
            {inv.status === "sent" && balance !== inv.amount_cents && (
              <tr>
                <td colSpan={3} className="num">Amount due</td>
                <td className="num">{money(balance)}</td>
              </tr>
            )}
          </tfoot>
        </table>

        {samples.length > 0 && (
          <section className="pay-samples">
            <span className="pay-label">A preview of your photos</span>
            <div className="pay-sample-grid">
              {samples.map((src) => (
                <img key={src} src={src} alt="Watermarked sample" loading="lazy" />
              ))}
            </div>
          </section>
        )}

        {inv.notes && <p className="pay-notes">{inv.notes}</p>}

        <section className="pay-action">
          {error && <p className="pay-alert err">{error}</p>}
          {inv.status === "paid" && (
            <p className="pay-alert ok">
              <strong>Paid in full. Thank you!</strong> Your photos are unlocked.
            </p>
          )}
          {inv.status === "void" && <p className="pay-alert">This invoice was cancelled and can&apos;t be paid.</p>}
          {confirming && (
            <p className="pay-alert ok">
              <strong>Payment received.</strong> Confirming with the bank… this page updates in a few seconds.
            </p>
          )}
          {inv.status === "sent" && !confirming && balance > 0 && (
            <form action={payNow.bind(null, token)}>
              <button type="submit" className="pay-btn">
                Pay {money(balance)} securely
              </button>
              <p className="pay-secure">Card payment by Stripe. Your photos unlock as soon as payment goes through.</p>
            </form>
          )}
        </section>
      </article>
      <p className="pay-foot">
        {biz.friendly_name}
        {biz.website ? ` · ${biz.website.replace(/^https?:\/\//, "")}` : ""}
      </p>
    </main>
  );
}
