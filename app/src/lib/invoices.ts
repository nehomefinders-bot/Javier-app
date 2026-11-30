import "server-only";
import Stripe from "stripe";
import { createAdminClient } from "@/lib/supabase/admin";
import { PHOTO_BUCKET } from "@/lib/storage";

/**
 * A6 Invoicing and Stripe payments (Aileen). Full payment only.
 *
 *   draft --send--> sent --paid in full (Stripe webhook or manual)--> paid
 *     \______________________ void _____________________/
 *
 * When an invoice is paid in full: project -> "paid", gallery -> "released"
 * (A7: the payment lock in src/lib/access.ts then lets the client download
 * full-resolution photos).
 *
 * Everything here uses the service role: callers must check the user is an
 * admin, except the pay-link functions, which are keyed by the invoice's
 * secret pay_token.
 */

export class InvoiceError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

export interface InvoiceItemInput {
  description: string;
  quantity: number;
  unit_amount_cents: number;
}

export interface InvoiceRecord {
  id: string;
  number: string;
  project_id: string;
  customer_id: string;
  description: string | null;
  notes: string | null;
  amount_cents: number;
  currency: string;
  status: "draft" | "sent" | "partially_paid" | "paid" | "void";
  due_date: string | null;
  sent_at: string | null;
  paid_at: string | null;
  pay_token: string;
  stripe_checkout_id: string | null;
  stripe_checkout_url: string | null;
  stripe_checkout_expires_at: string | null;
  created_at: string;
}

const INVOICE_COLS =
  "id, number, project_id, customer_id, description, notes, amount_cents, currency, status, due_date, sent_at, paid_at, pay_token, stripe_checkout_id, stripe_checkout_url, stripe_checkout_expires_at, created_at";

let stripeClient: Stripe | null = null;
export function stripeConfigured(): boolean {
  return Boolean(process.env.STRIPE_SECRET_KEY);
}
export function getStripe(): Stripe {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new InvoiceError("Online payments aren't set up yet (missing Stripe key).", 503);
  stripeClient ??= new Stripe(key);
  return stripeClient;
}

export function formatMoney(cents: number, currency = "usd"): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: currency.toUpperCase() }).format(cents / 100);
}

async function getInvoice(id: string): Promise<InvoiceRecord> {
  const db = createAdminClient();
  const { data } = await db.from("invoices").select(INVOICE_COLS).eq("id", id).maybeSingle<InvoiceRecord>();
  if (!data) throw new InvoiceError("Invoice not found", 404);
  return data;
}

export async function getInvoiceByToken(token: string): Promise<InvoiceRecord | null> {
  if (!/^[0-9a-f]{48}$/.test(token)) return null;
  const db = createAdminClient();
  const { data } = await db.from("invoices").select(INVOICE_COLS).eq("pay_token", token).maybeSingle<InvoiceRecord>();
  return data ?? null;
}

export async function getBalanceCents(invoiceId: string): Promise<number> {
  const db = createAdminClient();
  const { data } = await db.from("invoice_balances").select("balance_cents").eq("invoice_id", invoiceId).maybeSingle();
  return data?.balance_cents ?? 0;
}

/** New draft invoice for a project, due in 7 days. Returns its id. */
export async function createDraftInvoice(projectId: string): Promise<string> {
  const db = createAdminClient();
  const { data: project } = await db.from("projects").select("id, customer_id, title").eq("id", projectId).maybeSingle();
  if (!project) throw new InvoiceError("Project not found", 404);
  const { data: profile } = await db.from("business_profile").select("currency").eq("id", true).maybeSingle();

  const due = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
  const { data, error } = await db
    .from("invoices")
    .insert({
      project_id: project.id,
      customer_id: project.customer_id,
      description: project.title,
      amount_cents: 0,
      currency: (profile?.currency ?? "USD").toLowerCase(),
      status: "draft",
      due_date: due,
    })
    .select("id")
    .single();
  if (error) throw error;
  return data.id;
}

/** Replace an unpaid invoice's items, due date and notes. */
export async function saveInvoice(
  invoiceId: string,
  input: { items: InvoiceItemInput[]; due_date: string | null; notes: string | null; description: string | null },
): Promise<void> {
  const inv = await getInvoice(invoiceId);
  if (inv.status === "paid" || inv.status === "void") throw new InvoiceError("Paid or void invoices can't be changed");
  if (inv.status === "sent" && (await getBalanceCents(invoiceId)) < inv.amount_cents) {
    throw new InvoiceError("This invoice already has a payment and can't be changed");
  }
  const items = input.items.filter((i) => i.description.trim());
  if (!items.length) throw new InvoiceError("Add at least one line item");

  const db = createAdminClient();
  await db.from("invoice_items").delete().eq("invoice_id", invoiceId);
  const { error } = await db.from("invoice_items").insert(
    items.map((i, idx) => ({
      invoice_id: invoiceId,
      description: i.description.trim().slice(0, 300),
      quantity: i.quantity,
      unit_amount_cents: i.unit_amount_cents,
      sort_order: idx,
    })),
  );
  if (error) throw error;
  await db
    .from("invoices")
    .update({ due_date: input.due_date, notes: input.notes, description: input.description })
    .eq("id", invoiceId);

  // The amount may have changed: any open Stripe checkout is now stale
  await expireCheckout(inv);
}

/** Draft -> sent. The gallery stays locked until this is paid. */
export async function sendInvoice(invoiceId: string): Promise<void> {
  const inv = await getInvoice(invoiceId);
  if (inv.status !== "draft") throw new InvoiceError("Only draft invoices can be sent");
  if (inv.amount_cents <= 0) throw new InvoiceError("The invoice total must be more than $0");
  const db = createAdminClient();
  await db.from("invoices").update({ status: "sent", sent_at: new Date().toISOString() }).eq("id", invoiceId);
  await db.from("projects").update({ status: "invoiced" }).eq("id", inv.project_id).in("status", ["booked", "shot", "uploaded"]);
  await db.from("galleries").update({ delivery_status: "locked" }).eq("project_id", inv.project_id).eq("delivery_status", "uploaded");
}

export async function voidInvoice(invoiceId: string): Promise<void> {
  const inv = await getInvoice(invoiceId);
  if (inv.status === "paid") throw new InvoiceError("A paid invoice can't be voided. Refund it in Stripe instead.");
  const db = createAdminClient();
  await expireCheckout(inv);
  await db.from("invoices").update({ status: "void", voided_at: new Date().toISOString() }).eq("id", invoiceId);
}

export async function deleteDraftInvoice(invoiceId: string): Promise<string> {
  const inv = await getInvoice(invoiceId);
  if (inv.status !== "draft") throw new InvoiceError("Only drafts can be deleted. Void a sent invoice instead.");
  const db = createAdminClient();
  await db.from("invoices").delete().eq("id", invoiceId);
  return inv.project_id;
}

/** Cash, check or bank transfer received outside Stripe: pays the full balance. */
export async function recordManualPayment(
  invoiceId: string,
  method: "cash" | "check" | "bank_transfer" | "other",
  note: string | null,
  actorId: string,
): Promise<void> {
  const inv = await getInvoice(invoiceId);
  if (inv.status !== "sent") throw new InvoiceError("Only sent, unpaid invoices can be marked paid");
  const balance = await getBalanceCents(invoiceId);
  if (balance <= 0) throw new InvoiceError("Nothing left to pay");
  const db = createAdminClient();
  const { error } = await db.from("payments").insert({
    invoice_id: invoiceId,
    amount_cents: balance,
    status: "succeeded",
    method,
    note,
    recorded_by: actorId,
  });
  if (error) throw error;
  await expireCheckout(inv);
  await settleIfPaid(invoiceId);
}

/* ------------------------------------------------------------------ */
/* Stripe                                                              */
/* ------------------------------------------------------------------ */

async function expireCheckout(inv: InvoiceRecord) {
  if (!inv.stripe_checkout_id || !stripeConfigured()) return;
  try {
    await getStripe().checkout.sessions.expire(inv.stripe_checkout_id);
  } catch {
    // already completed or expired
  }
  const db = createAdminClient();
  await db
    .from("invoices")
    .update({ stripe_checkout_id: null, stripe_checkout_url: null, stripe_checkout_expires_at: null })
    .eq("id", inv.id);
}

/**
 * Stripe Checkout for the full balance. Reuses an open session so a client
 * clicking "Pay" twice doesn't get two payment pages.
 */
export async function checkoutUrlForToken(token: string, origin: string): Promise<string> {
  const inv = await getInvoiceByToken(token);
  if (!inv) throw new InvoiceError("Invoice not found", 404);
  if (inv.status === "paid") throw new InvoiceError("This invoice is already paid.");
  if (inv.status !== "sent") throw new InvoiceError("This invoice can't be paid online.");
  const balance = await getBalanceCents(inv.id);
  if (balance <= 0) throw new InvoiceError("This invoice is already paid.");

  const stillOpen =
    inv.stripe_checkout_url &&
    inv.stripe_checkout_expires_at &&
    new Date(inv.stripe_checkout_expires_at).getTime() > Date.now() + 5 * 60 * 1000;
  if (stillOpen) return inv.stripe_checkout_url!;

  const db = createAdminClient();
  const [{ data: customer }, { data: profile }] = await Promise.all([
    db.from("customers").select("email").eq("id", inv.customer_id).maybeSingle(),
    db.from("business_profile").select("friendly_name").eq("id", true).maybeSingle(),
  ]);

  const expiresAt = Math.floor(Date.now() / 1000) + 60 * 60; // 1 hour
  const session = await getStripe().checkout.sessions.create(
    {
      mode: "payment",
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: inv.currency,
            unit_amount: balance,
            product_data: {
              name: `Invoice ${inv.number}${inv.description ? `: ${inv.description}` : ""}`.slice(0, 250),
              description: profile?.friendly_name ?? undefined,
            },
          },
        },
      ],
      customer_email: customer?.email ?? undefined,
      client_reference_id: inv.id,
      metadata: { invoice_id: inv.id, invoice_number: inv.number },
      payment_intent_data: { metadata: { invoice_id: inv.id, invoice_number: inv.number } },
      success_url: `${origin}/pay/${token}?paid=1`,
      cancel_url: `${origin}/pay/${token}`,
      expires_at: expiresAt,
    },
    { idempotencyKey: `invoice-${inv.id}-${balance}-${Math.floor(Date.now() / 600000)}` },
  );
  if (!session.url) throw new InvoiceError("Stripe didn't return a payment page. Please try again.", 502);

  await db
    .from("invoices")
    .update({
      stripe_checkout_id: session.id,
      stripe_checkout_url: session.url,
      stripe_checkout_expires_at: new Date(expiresAt * 1000).toISOString(),
    })
    .eq("id", inv.id);
  return session.url;
}

/** Webhook: Stripe confirmed money for a checkout session. Safe to call twice. */
export async function recordStripePayment(session: Stripe.Checkout.Session, eventId: string): Promise<void> {
  const invoiceId = session.metadata?.invoice_id ?? session.client_reference_id;
  if (!invoiceId || session.payment_status !== "paid") return;

  const db = createAdminClient();
  const paymentIntent =
    typeof session.payment_intent === "string" ? session.payment_intent : session.payment_intent?.id ?? null;

  const { error } = await db.from("payments").insert({
    invoice_id: invoiceId,
    amount_cents: session.amount_total ?? 0,
    status: "succeeded",
    method: "stripe",
    stripe_payment_intent: paymentIntent,
    stripe_event_id: eventId,
  });
  // 23505 = this payment was already recorded (Stripe retried the event)
  if (error && error.code !== "23505") throw error;

  await db
    .from("invoices")
    .update({ stripe_checkout_id: null, stripe_checkout_url: null, stripe_checkout_expires_at: null })
    .eq("id", invoiceId);
  await settleIfPaid(invoiceId);
}

/** Webhook: a delayed payment method (e.g. bank debit) failed. */
export async function recordStripeFailure(session: Stripe.Checkout.Session, eventId: string): Promise<void> {
  const invoiceId = session.metadata?.invoice_id ?? session.client_reference_id;
  if (!invoiceId) return;
  const db = createAdminClient();
  const paymentIntent =
    typeof session.payment_intent === "string" ? session.payment_intent : session.payment_intent?.id ?? null;
  const { error } = await db.from("payments").insert({
    invoice_id: invoiceId,
    amount_cents: session.amount_total ?? 0,
    status: "failed",
    method: "stripe",
    stripe_payment_intent: null,
    stripe_event_id: eventId,
    note: paymentIntent ? `Stripe payment ${paymentIntent} failed` : "Stripe payment failed",
  });
  if (error && error.code !== "23505") throw error;
}

/**
 * If nothing is left to pay: invoice -> paid, project -> paid, gallery ->
 * released (client can now download full resolution).
 */
export async function settleIfPaid(invoiceId: string): Promise<boolean> {
  const inv = await getInvoice(invoiceId);
  if (inv.status === "void") return false;
  if ((await getBalanceCents(invoiceId)) > 0) return false;

  const db = createAdminClient();
  const now = new Date().toISOString();
  if (inv.status !== "paid") {
    await db.from("invoices").update({ status: "paid", paid_at: now }).eq("id", invoiceId);
  }

  // Every invoice on the project settled? Then the project is paid and the
  // gallery is released.
  const { data: open } = await db
    .from("invoice_balances")
    .select("invoice_id")
    .eq("project_id", inv.project_id)
    .gt("balance_cents", 0);
  if (open?.length) return true;

  await db.from("projects").update({ status: "paid" }).eq("id", inv.project_id).neq("status", "delivered");
  const { data: gallery } = await db
    .from("galleries")
    .select("id, delivery_status, released_at")
    .eq("project_id", inv.project_id)
    .maybeSingle();
  if (gallery && !gallery.released_at) {
    await db
      .from("galleries")
      .update({
        released_at: now,
        released_by: null,
        delivery_status: gallery.delivery_status === "downloaded" ? "downloaded" : "released",
      })
      .eq("id", gallery.id);
    await db.from("gallery_access_log").insert({
      gallery_id: gallery.id,
      action: "auto_release",
      note: `Invoice ${inv.number} paid in full`,
    });
  }
  return true;
}

/** Watermarked invoice samples (Peter's P7 previews) for the pay page. */
export async function sampleUrlsForProject(projectId: string, max = 6): Promise<string[]> {
  const db = createAdminClient();
  const { data: gallery } = await db.from("galleries").select("id").eq("project_id", projectId).maybeSingle();
  if (!gallery) return [];
  const { data: photos } = await db
    .from("photos")
    .select("preview_path")
    .eq("gallery_id", gallery.id)
    .eq("status", "uploaded")
    .eq("is_sample", true)
    .not("preview_path", "is", null)
    .order("sort_order")
    .limit(max);
  const paths = (photos ?? []).map((p) => p.preview_path as string);
  if (!paths.length) return [];
  const { data } = await db.storage.from(PHOTO_BUCKET).createSignedUrls(paths, 3600);
  return (data ?? []).map((d) => d.signedUrl).filter(Boolean) as string[];
}
