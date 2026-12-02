import { z } from "zod";
import { denyResponse, requireAdminOrInternal } from "@/lib/access";
import { AppointmentError, createAppointment, listAppointments } from "@/lib/calendar/appointments";

export const dynamic = "force-dynamic";
const NO_STORE = { "Cache-Control": "no-store, no-cache, must-revalidate" };

const createInput = z.object({
  title: z.string().trim().max(250).nullable().optional(),
  service_name: z.string().trim().max(200).nullable().optional(),
  customer_id: z.string().uuid().nullable().optional(),
  project_id: z.string().uuid().nullable().optional(),
  starts_at: z.string().datetime({ offset: true }),
  ends_at: z.string().datetime({ offset: true }),
  all_day: z.boolean().optional(),
  address: z.string().trim().max(500).nullable().optional(),
  notes: z.string().trim().max(2000).nullable().optional(),
  status: z.enum(["requested", "scheduled"]).optional(),
  slot_override: z.boolean().optional(),
  override_note: z.string().trim().max(500).nullable().optional(),
});

/** GET /api/appointments?from=ISO&to=ISO  (admin) */
export async function GET(request: Request) {
  const decision = await requireAdminOrInternal(request);
  if (!decision.allowed) return denyResponse(decision);
  const u = new URL(request.url);
  const from = new Date(u.searchParams.get("from") ?? Date.now() - 30 * 86400000);
  const to = new Date(u.searchParams.get("to") ?? Date.now() + 365 * 86400000);
  if (isNaN(+from) || isNaN(+to)) return Response.json({ error: "Bad dates" }, { status: 422 });
  return Response.json(await listAppointments({ from, to }), { headers: NO_STORE });
}

/** POST /api/appointments  - new appointment; pushed to the connected Google Calendar. */
export async function POST(request: Request) {
  const decision = await requireAdminOrInternal(request);
  if (!decision.allowed) return denyResponse(decision);
  const parsed = createInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: "Please check the appointment details", issues: parsed.error.flatten().fieldErrors }, { status: 422 });
  }
  try {
    return Response.json(await createAppointment(parsed.data, "admin"), { status: 201 });
  } catch (e) {
    if (e instanceof AppointmentError) {
      const reasons = (e as AppointmentError & { reasons?: string[] }).reasons;
      return Response.json({ error: e.message, reasons }, { status: e.status });
    }
    console.error(e);
    return Response.json({ error: "Could not save the appointment" }, { status: 500 });
  }
}
