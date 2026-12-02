import { denyResponse, requireAdminOrInternal } from "@/lib/access";
import { getUpcomingAppointments } from "@/lib/calendar/appointments";

export const dynamic = "force-dynamic";

/**
 * GET /api/appointments/upcoming?days=14&limit=50&ready_for_upload=1
 *
 * Upcoming appointments feed for Aileen's dashboard pipeline (P6, Contract A/D).
 * Auth: signed-in admin, or header `x-internal-secret: $INTERNAL_API_SECRET`.
 */
export async function GET(request: Request) {
  const decision = await requireAdminOrInternal(request);
  if (!decision.allowed) return denyResponse(decision);
  const u = new URL(request.url);
  const days = Math.min(Math.max(Number(u.searchParams.get("days") ?? 30) || 30, 1), 365);
  const limit = Math.min(Math.max(Number(u.searchParams.get("limit") ?? 50) || 50, 1), 200);
  const flag = u.searchParams.get("ready_for_upload");
  const readyForUpload = flag === "1" || flag === "true" ? true : flag === "0" || flag === "false" ? false : undefined;
  const from = u.searchParams.get("from") ? new Date(u.searchParams.get("from")!) : new Date();
  const to = u.searchParams.get("to") ? new Date(u.searchParams.get("to")!) : new Date(from.getTime() + days * 86400000);
  if (isNaN(+from) || isNaN(+to)) return Response.json({ error: "Bad dates" }, { status: 422 });
  const appointments = await getUpcomingAppointments({ from, to, readyForUpload, limit });
  return Response.json({ from: from.toISOString(), to: to.toISOString(), count: appointments.length, appointments });
}
