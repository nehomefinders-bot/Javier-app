import { recommendedSlots } from "@/lib/calendar/slots";

export const dynamic = "force-dynamic";

/**
 * GET /api/appointments/slots?date=YYYY-MM-DD&minutes=60
 *
 * Recommended booking slots for the public inquiry/booking form.
 * No login. Returns only free start/end times — no client names.
 * Blocked-off time, existing appointments, and hours outside Mon–Sat 9–5
 * Eastern are omitted. The admin can still book those times as an override.
 */
export async function GET(request: Request) {
  const u = new URL(request.url);
  const date = u.searchParams.get("date") ?? "";
  const minutes = u.searchParams.get("minutes") ? Number(u.searchParams.get("minutes")) : undefined;
  try {
    return Response.json(await recommendedSlots({ date, durationMin: minutes }));
  } catch (e) {
    const status = typeof (e as { status?: number }).status === "number" ? (e as { status: number }).status : 500;
    const message = status < 500 && e instanceof Error ? e.message : "Could not load recommended times";
    if (status >= 500) console.error(e);
    return Response.json({ error: message }, { status });
  }
}
