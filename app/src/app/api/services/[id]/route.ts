import { denyResponse, requireAdminOrInternal } from "@/lib/access";
import { getServiceCatalogItem } from "@/lib/services";

export const dynamic = "force-dynamic";

/**
 * GET /api/services/[id]
 *
 * One catalog row for Aileen's invoice module.
 * Auth: signed-in admin, or header x-internal-secret matching INTERNAL_API_SECRET.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const decision = await requireAdminOrInternal(request);
  if (!decision.allowed) return denyResponse(decision);
  const { id } = await params;
  try {
    const service = await getServiceCatalogItem(id);
    if (!service) return Response.json({ error: "Service not found" }, { status: 404 });
    return Response.json({ service });
  } catch (e) {
    console.error(e);
    return Response.json({ error: "Could not load the service" }, { status: 500 });
  }
}
