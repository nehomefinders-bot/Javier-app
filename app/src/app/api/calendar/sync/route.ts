import { denyResponse, requireAdminOrInternal } from "@/lib/access";
import { publicCalendarConfig } from "@/lib/calendar/config";
import { getLastCalendarSync, syncCalendar } from "@/lib/calendar/sync";

export const maxDuration = 60;
export const dynamic = "force-dynamic";

/** GET /api/calendar/sync  - connection status + last sync (admin). */
export async function GET(request: Request) {
  const decision = await requireAdminOrInternal(request);
  if (!decision.allowed) return denyResponse(decision);
  return Response.json({ config: publicCalendarConfig(), last: await getLastCalendarSync() });
}

/** POST /api/calendar/sync  - "Sync with Google now" (admin). */
export async function POST(request: Request) {
  const decision = await requireAdminOrInternal(request);
  if (!decision.allowed) return denyResponse(decision);
  return Response.json(await syncCalendar({ trigger: "dashboard" }));
}
