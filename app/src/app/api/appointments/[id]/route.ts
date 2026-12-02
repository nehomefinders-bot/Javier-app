import { z } from "zod";
import { denyResponse, requireAdminOrInternal } from "@/lib/access";
import { AppointmentError, setAppointmentStatus, updateAppointment } from "@/lib/calendar/appointments";
import { resendAppointmentEmails } from "@/lib/email/send";

export const dynamic = "force-dynamic";

const patchInput = z.object({
  action: z.enum(["confirm", "complete", "cancel", "reopen", "resend_email"]).optional(),
  customer_id: z.string().uuid().nullable().optional(),
  project_id: z.string().uuid().nullable().optional(),
  title: z.string().trim().min(1).max(250).optional(),
  service_name: z.string().trim().max(200).nullable().optional(),
  starts_at: z.string().datetime({ offset: true }).optional(),
  ends_at: z.string().datetime({ offset: true }).optional(),
  all_day: z.boolean().optional(),
  address: z.string().trim().max(500).nullable().optional(),
  notes: z.string().trim().max(2000).nullable().optional(),
  slot_override: z.boolean().optional(),
  override_note: z.string().trim().max(500).nullable().optional(),
});

/**
 * PATCH /api/appointments/:id
 *   { action: "confirm" | "complete" | "cancel" | "reopen" }  or  edited fields.
 * Changes are written to the connected Google Calendar. Nothing is deleted:
 * a cancelled appointment stays (as "CANCELLED – ..." in the calendar).
 */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const decision = await requireAdminOrInternal(request);
  if (!decision.allowed) return denyResponse(decision);
  const { id } = await params;
  const parsed = patchInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: "Please check the appointment details", issues: parsed.error.flatten().fieldErrors }, { status: 422 });
  }
  try {
    const { action, ...fields } = parsed.data;
    if (action === "resend_email") {
      const mail = await resendAppointmentEmails(id);
      return Response.json({ ok: true, email_status: mail.status, customerEmailed: mail.customerEmailed });
    }
    let result = Object.keys(fields).length ? await updateAppointment(id, fields) : null;
    if (action) {
      result = await setAppointmentStatus(id, action);
      if (action === "complete") {
        // Mileage: log the trip for this shoot straight away
        const { syncMileage } = await import("@/lib/mileage/sync");
        await syncMileage({ trigger: "appointment-complete", skipCalendar: true }).catch(() => null);
      }
    }
    if (!result) return Response.json({ error: "Nothing to change" }, { status: 422 });
    return Response.json(result);
  } catch (e) {
    if (e instanceof AppointmentError) {
      const reasons = (e as AppointmentError & { reasons?: string[] }).reasons;
      return Response.json({ error: e.message, reasons }, { status: e.status });
    }
    console.error(e);
    return Response.json({ error: "Could not update the appointment" }, { status: 500 });
  }
}
