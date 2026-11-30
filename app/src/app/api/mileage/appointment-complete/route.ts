import { z } from "zod";
import { denyResponse, requireAdminOrInternal } from "@/lib/access";
import { syncMileage } from "@/lib/mileage/sync";

export const maxDuration = 60;

const input = z.object({
  appointment_id: z.string().trim().min(1).max(200),
  address: z.string().trim().min(6).max(500),
  starts_at: z.string().datetime({ offset: true }),
  ends_at: z.string().datetime({ offset: true }).optional(),
  title: z.string().trim().max(200).optional(),
});

/**
 * POST /api/mileage/appointment-complete
 * Logs the trip for one completed appointment right away. For Peter's
 * P6 "mark complete" action, a GoHighLevel workflow webhook, or any
 * other system. Header: x-internal-secret: $INTERNAL_API_SECRET.
 * Body: { appointment_id, address, starts_at, ends_at?, title? }
 * Safe to call twice: the same appointment_id never makes two trips.
 */
export async function POST(request: Request) {
  const decision = await requireAdminOrInternal(request);
  if (!decision.allowed) return denyResponse(decision);
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: "Invalid appointment", issues: parsed.error.flatten().fieldErrors }, { status: 422 });
  }
  const a = parsed.data;
  const summary = await syncMileage({
    trigger: "webhook",
    extra: [
      {
        source: "webhook",
        ref: a.appointment_id,
        title: a.title ?? "Appointment",
        address: a.address,
        starts_at: new Date(a.starts_at).toISOString(),
        ends_at: new Date(a.ends_at ?? a.starts_at).toISOString(),
      },
    ],
  });
  return Response.json(summary);
}
