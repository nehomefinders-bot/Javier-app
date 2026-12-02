import { denyResponse, requireAdminOrInternal } from "@/lib/access";
import { getWatermarkedSamples } from "@/lib/watermark/samples";

export const dynamic = "force-dynamic";

/**
 * GET /api/watermark/samples?gallery_id=|project_id=|customer_id=
 *     [&samples_only=1][&ttl=3600][&limit=40]
 *
 * Invoice email + locked-gallery contract (P7). Auth: signed-in admin, or
 * header `x-internal-secret: $INTERNAL_API_SECRET`.
 * Returns signed URLs of watermarked previews only — never originals.
 */
export async function GET(request: Request) {
  const decision = await requireAdminOrInternal(request);
  if (!decision.allowed) return denyResponse(decision);
  const u = new URL(request.url);
  const samplesOnlyParam = u.searchParams.get("samples_only");
  try {
    const result = await getWatermarkedSamples({
      galleryId: u.searchParams.get("gallery_id") ?? undefined,
      projectId: u.searchParams.get("project_id") ?? undefined,
      customerId: u.searchParams.get("customer_id") ?? undefined,
      samplesOnly: samplesOnlyParam === "0" || samplesOnlyParam === "false" ? false : true,
      ttl: u.searchParams.get("ttl") ? Number(u.searchParams.get("ttl")) : undefined,
      limit: u.searchParams.get("limit") ? Number(u.searchParams.get("limit")) : undefined,
    });
    return Response.json(result);
  } catch (e) {
    const status = typeof (e as { status?: number }).status === "number" ? (e as { status: number }).status : 500;
    const message = status < 500 && e instanceof Error ? e.message : "Could not load watermarked samples";
    if (status >= 500) console.error(e);
    return Response.json({ error: message }, { status });
  }
}
