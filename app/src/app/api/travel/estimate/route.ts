import { z } from "zod";
import { denyResponse, requireAdminOrInternal } from "@/lib/access";
import { formatTravelEstimate } from "@/lib/travel/format";
import { estimateTravelFromHome, routeBetween } from "@/lib/travel/adapter";

export const dynamic = "force-dynamic";

const input = z.object({
  from: z.string().trim().max(500).optional(),
  to: z.string().trim().min(1).max(500),
  from_home: z.boolean().optional(),
});

/**
 * POST /api/travel/estimate  { from?, to, from_home? }
 *
 * Admin (or internal) drive-time estimate. Uses the cached Google / OSRM /
 * default travel service. Never returns the Maps API key.
 */
export async function POST(request: Request) {
  const decision = await requireAdminOrInternal(request);
  if (!decision.allowed) return denyResponse(decision);
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Enter a destination address" }, { status: 422 });
  const { from, to, from_home } = parsed.data;
  try {
    const result = from_home || !from ? await estimateTravelFromHome(to) : await routeBetween(from, to, { allowDefault: true });
    const copy = formatTravelEstimate(result);
    return Response.json({
      minutes: result.minutes,
      seconds: result.seconds,
      meters: result.meters,
      source: result.source,
      assumed: result.assumed,
      cached: result.cached,
      reason: result.reason ?? null,
      label: copy.label,
      title: copy.title,
      from_home: Boolean(from_home || !from),
      home_address: "home_address" in result ? result.home_address : null,
    });
  } catch (e) {
    console.error(e);
    return Response.json({ error: "Could not estimate travel time" }, { status: 502 });
  }
}
