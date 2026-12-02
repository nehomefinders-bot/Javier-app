import { z } from "zod";
import { denyResponse, requireAdminOrInternal } from "@/lib/access";
import { formatTravelEstimate } from "@/lib/travel/format";
import { routeBetween } from "@/lib/travel/adapter";

const input = z.object({
  from: z.string().trim().min(3).max(500),
  to: z.string().trim().min(3).max(500),
  round_trip: z.boolean().default(false),
});

/** POST /api/mileage/distance  { from, to, round_trip } -> { miles, minutes, provider } */
export async function POST(request: Request) {
  const decision = await requireAdminOrInternal(request);
  if (!decision.allowed) return denyResponse(decision);
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Enter both addresses" }, { status: 422 });
  const { from, to, round_trip } = parsed.data;
  try {
    const out = await routeBetween(from, to, { allowDefault: false });
    if (out.source === "default") return Response.json({ error: "No driving route found" }, { status: 502 });
    let meters = out.meters ?? 0;
    let seconds = out.seconds ?? 0;
    if (round_trip) {
      const back = await routeBetween(to, from, { allowDefault: false });
      if (back.source === "default") return Response.json({ error: "No driving route found" }, { status: 502 });
      meters += back.meters ?? 0;
      seconds += back.seconds ?? 0;
    }
    const minutes = Math.max(0, Math.ceil(seconds / 60));
    const source = out.source;
    const copy = formatTravelEstimate({ minutes, source, assumed: out.assumed });
    return Response.json({
      miles: Math.round((meters / 1609.344) * 100) / 100,
      minutes,
      source,
      assumed: out.assumed,
      cached: out.cached,
      provider: source === "same_address" ? "same-address" : source,
      label: copy.label,
      title: copy.title,
    });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 502 });
  }
}
