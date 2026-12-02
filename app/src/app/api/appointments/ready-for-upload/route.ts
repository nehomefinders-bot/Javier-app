import { z } from "zod";
import { denyResponse, requireAdminOrInternal } from "@/lib/access";
import { AppointmentError, clearReadyForUpload } from "@/lib/calendar/appointments";

export const dynamic = "force-dynamic";

const input = z
  .object({
    appointment_id: z.string().uuid().optional(),
    project_id: z.string().uuid().optional(),
    ready_for_upload: z.literal(false),
  })
  .refine((v) => v.appointment_id || v.project_id, { message: "Pass appointment_id or project_id" });

/**
 * POST /api/appointments/ready-for-upload
 * Body: { appointment_id? or project_id, ready_for_upload: false }
 *
 * Ack for Aileen: clear the "Ready for upload" flag when a gallery is created.
 * Auth: signed-in admin, or header `x-internal-secret: $INTERNAL_API_SECRET`.
 * The flag is also cleared automatically when the first photo is uploaded.
 */
export async function POST(request: Request) {
  const decision = await requireAdminOrInternal(request);
  if (!decision.allowed) return denyResponse(decision);
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Pass appointment_id or project_id, and ready_for_upload: false" }, { status: 422 });
  try {
    return Response.json(await clearReadyForUpload({ appointmentId: parsed.data.appointment_id, projectId: parsed.data.project_id }));
  } catch (e) {
    if (e instanceof AppointmentError) return Response.json({ error: e.message }, { status: e.status });
    console.error(e);
    return Response.json({ error: "Could not update the flag" }, { status: 500 });
  }
}
