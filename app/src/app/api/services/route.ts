import { denyResponse, requireAdminOrInternal } from "@/lib/access";
import { listServiceCatalog } from "@/lib/services";

export const dynamic = "force-dynamic";

/**
 * GET /api/services
 *
 * Catalog for Aileen's invoice module (and the admin UI).
 * Auth: signed-in admin, or header x-internal-secret matching INTERNAL_API_SECRET.
 * Query: ?active=1 to return only active services.
 *
 * Each item: id, name, price_cents, currency, duration_minutes,
 * prep_buffer_minutes, active (plus description, category, aliases).
 * price_cents of 0 means Jackie has not set a price yet — do not treat 0 as a quote.
 */
export async function GET(request: Request) {
  const decision = await requireAdminOrInternal(request);
  if (!decision.allowed) return denyResponse(decision);
  const activeOnly = ["1", "true", "yes"].includes((new URL(request.url).searchParams.get("active") ?? "").toLowerCase());
  try {
    const services = await listServiceCatalog({ activeOnly });
    return Response.json({ services });
  } catch (e) {
    console.error(e);
    return Response.json({ error: "Could not load services" }, { status: 500 });
  }
}
