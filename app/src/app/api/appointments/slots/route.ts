import { recommendedSlots } from "@/lib/calendar/slots";

export const dynamic = "force-dynamic";

/**
 * GET /api/appointments/slots?date=YYYY-MM-DD&minutes=60&service_id=<uuid>
 *
 * Recommended booking slots for the public inquiry/booking form.
 * No login. Returns only free start/end times — no client names.
 * Hours, days off, the gap between jobs, and the start interval come from
 * Settings > Scheduling. When service_id is given, slot length is that
 * service's duration (or minutes, if also provided) plus its prep buffer.
 * The admin can still book hidden times as an override.
 */
export async function GET(request: Request) {
  const u = new URL(request.url);
  const date = u.searchParams.get("date") ?? "";
  const minutes = u.searchParams.get("minutes") ? Number(u.searchParams.get("minutes")) : undefined;
  const serviceId = u.searchParams.get("service_id") || undefined;
  try {
    return Response.json(await recommendedSlots({ date, durationMin: minutes, serviceId }));
  } catch (e) {
    const status = typeof (e as { status?: number }).status === "number" ? (e as { status: number }).status : 500;
    const message = status < 500 && e instanceof Error ? e.message : "Could not load recommended times";
    if (status >= 500) console.error(e);
    return Response.json({ error: message }, { status });
  }
}
