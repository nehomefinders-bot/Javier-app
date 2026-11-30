import { z } from "zod";
import { denyResponse, requireAdminOrInternal } from "@/lib/access";
import { drivingLeg } from "@/lib/mileage/geo";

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
    const out = await drivingLeg(from, to);
    let miles = out.miles;
    let seconds = out.seconds ?? 0;
    if (round_trip) {
      const back = await drivingLeg(to, from);
      miles += back.miles;
      seconds += back.seconds ?? 0;
    }
    return Response.json({
      miles: Math.round(miles * 100) / 100,
      minutes: Math.round(seconds / 60),
      provider: out.provider,
    });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 502 });
  }
}
