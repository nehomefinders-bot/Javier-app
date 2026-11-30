import type { CompletedAppointment } from "./types";

/** YYYY-MM-DD of an instant in a time zone. */
export function localDate(iso: string | Date, tz: string) {
  const d = typeof iso === "string" ? new Date(iso) : iso;
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
  } catch {
    return d.toISOString().slice(0, 10);
  }
}

export interface PlannedLeg {
  from: string;
  to: string;
}

export interface PlannedTrip {
  appointment: CompletedAppointment;
  trip_date: string;
  legs: PlannedLeg[];
  from_address: string | null;
  to_address: string;
  /** Set when the trip can't be fully measured (e.g. no home base yet). */
  review_reason: string | null;
}

/**
 * Chains each day's completed appointments:
 *   home -> shoot 1 -> shoot 2 -> ... -> last shoot -> home
 * Each appointment gets one trip: the drive TO it, and the last one of
 * the day also carries the drive back home. Without a home base the
 * first shoot of the day can't be measured and is flagged for review.
 */
export function planTrips(appts: CompletedAppointment[], home: string | null, tz: string): PlannedTrip[] {
  const byDay = new Map<string, CompletedAppointment[]>();
  const seen = new Set<string>();
  for (const a of appts) {
    const k = `${a.source}:${a.ref}`;
    if (seen.has(k)) continue;
    seen.add(k);
    const day = localDate(a.starts_at, tz);
    byDay.set(day, [...(byDay.get(day) ?? []), a]);
  }
  const out: PlannedTrip[] = [];
  for (const [day, list] of [...byDay.entries()].sort()) {
    list.sort((a, b) => a.starts_at.localeCompare(b.starts_at));
    list.forEach((a, i) => {
      const prev = i === 0 ? home : list[i - 1].address;
      const legs: PlannedLeg[] = [];
      let review: string | null = null;
      if (prev) legs.push({ from: prev, to: a.address });
      else review = "Home base not set, so the drive to the first shoot of the day can't be measured";
      const last = i === list.length - 1;
      if (last && home) legs.push({ from: a.address, to: home });
      out.push({
        appointment: a,
        trip_date: day,
        legs,
        from_address: prev,
        to_address: last && home ? `${a.address} (round trip back to home base)` : a.address,
        review_reason: review,
      });
    });
  }
  return out;
}
