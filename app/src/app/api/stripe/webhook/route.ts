import type Stripe from "stripe";
import { getStripe, recordStripeFailure, recordStripePayment } from "@/lib/invoices";

/**
 * POST /api/stripe/webhook
 *
 * Stripe calls this when a checkout finishes. The signature is checked with
 * STRIPE_WEBHOOK_SECRET so nobody else can mark an invoice paid. Handlers are
 * idempotent (Stripe may send the same event more than once).
 *
 * Subscribe the endpoint to:
 *   checkout.session.completed
 *   checkout.session.async_payment_succeeded
 *   checkout.session.async_payment_failed
 */
export async function POST(request: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  const signature = request.headers.get("stripe-signature");
  if (!secret || !signature) {
    return Response.json({ error: "Webhook not configured" }, { status: 400 });
  }

  const raw = await request.text();
  let event: Stripe.Event;
  try {
    event = getStripe().webhooks.constructEvent(raw, signature, secret);
  } catch {
    return Response.json({ error: "Invalid signature" }, { status: 400 });
  }

  try {
    switch (event.type) {
      case "checkout.session.completed":
      case "checkout.session.async_payment_succeeded":
        await recordStripePayment(event.data.object, event.id);
        break;
      case "checkout.session.async_payment_failed":
        await recordStripeFailure(event.data.object, event.id);
        break;
      default:
        break; // not something we act on
    }
  } catch (err) {
    console.error("stripe webhook failed", event.type, event.id, err);
    // 500 makes Stripe retry later
    return Response.json({ error: "Handler failed" }, { status: 500 });
  }
  return Response.json({ received: true });
}
