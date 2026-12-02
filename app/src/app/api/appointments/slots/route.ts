import { recommendedSlots, recommendedSlotsRange } from "@/lib/calendar/slots";
import { getSession, isAdmin } from "@/lib/auth";
import { getSchedulingSettings } from "@/lib/scheduling/settings";
import { bookingWindow, bookingWindowMessage, dateInBookingWindow } from "@/lib/booking/window";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const NO_STORE = { "Cache-Control": "no-store, no-cache, must-revalidate", Pragma: "no-cache" };

/**
 * GET /api/appointments/slots?date=YYYY-MM-DD&minutes=60&service_id=<uuid>&address=
 * GET /api/appointments/slots?from=YYYY-MM-DD&to=YYYY-MM-DD&minutes=60&service_id=<uuid>&address=
 *
 * Recommended booking slots for the public inquiry/booking form (and Aileen).
 * No login. Returns only free start/end times — no client names.
 * Always computed from current appointments, blocks, hours, days off, and
 * travel estimates (no stale cache). When `from` and `to` are given, returns
 * `{ days: [...] }` for that inclusive window (max 31 days). `address` is the
 * new job's location, used to estimate travel to/from neighboring jobs.
 */
export async function GET(request: Request) {
  const u = new URL(request.url);
  const date = u.searchParams.get("date") ?? "";
  const from = u.searchParams.get("from") ?? "";
  const to = u.searchParams.get("to") ?? "";
  const minutes = u.searchParams.get("minutes") ? Number(u.searchParams.get("minutes")) : undefined;
  const serviceId = u.searchParams.get("service_id") || undefined;
  const address = u.searchParams.get("address")?.trim() || undefined;
  try {
    const session = await getSession();
    if (!isAdmin(session)) {
      const settings = await getSchedulingSettings();
      const win = bookingWindow(settings.online_booking_window_days, new Date(), settings.timezone);
      const dates = from && to ? [from, to] : [date || from];
      for (const d of dates) {
        if (d && !dateInBookingWindow(d, settings.online_booking_window_days, new Date(), settings.timezone)) {
          return Response.json({ error: bookingWindowMessage(win.days, win.max) }, { status: 422, headers: NO_STORE });
        }
      }
    }
    const body =
      from && to
        ? await recommendedSlotsRange({ from, to, durationMin: minutes, serviceId, address })
        : await recommendedSlots({ date: date || from, durationMin: minutes, serviceId, address });
    return Response.json(body, { headers: NO_STORE });
  } catch (e) {
    const status = typeof (e as { status?: number }).status === "number" ? (e as { status: number }).status : 500;
    const message = status < 500 && e instanceof Error ? e.message : "Could not load recommended times";
    if (status >= 500) console.error(e);
    return Response.json({ error: message }, { status, headers: NO_STORE });
  }
}
