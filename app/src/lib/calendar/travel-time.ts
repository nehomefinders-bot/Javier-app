import "server-only";
import { drivingLeg, normalizeAddress } from "@/lib/mileage/geo";

export type TravelEstimate = {
  minutes: number;
  assumed: boolean;
  reason?: "missing_address" | "unresolvable" | "same_address";
};

const memory = new Map<string, { at: number; value: TravelEstimate }>();
const TTL_MS = 10 * 60 * 1000;
const FAIL_TTL_MS = 2 * 60 * 1000;

function key(a: string, b: string) {
  return `${normalizeAddress(a)}→${normalizeAddress(b)}`;
}

/**
 * Driving time between two job addresses. Uses the mileage geocoder and
 * OSRM (or Google Routes when GOOGLE_MAPS_API_KEY is set), cached in
 * mileage_route_cache / mileage_geocode_cache plus a short in-memory memo.
 * Missing or unresolvable addresses fall back to defaultMinutes and are flagged.
 */
export async function estimateTravelMinutes(
  fromAddress: string | null | undefined,
  toAddress: string | null | undefined,
  defaultMinutes: number,
): Promise<TravelEstimate> {
  const fallback = Math.max(0, defaultMinutes || 0);
  const from = fromAddress?.trim() || "";
  const to = toAddress?.trim() || "";
  if (!from || !to) return { minutes: fallback, assumed: true, reason: "missing_address" };
  if (normalizeAddress(from) === normalizeAddress(to)) {
    return { minutes: 0, assumed: false, reason: "same_address" };
  }

  const k = key(from, to);
  const hit = memory.get(k);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value;

  try {
    const leg = await drivingLeg(from, to);
    const minutes =
      leg.seconds != null && Number.isFinite(leg.seconds)
        ? Math.max(0, Math.ceil(leg.seconds / 60))
        : Math.max(0, Math.ceil((leg.miles / 30) * 60));
    const value: TravelEstimate = { minutes, assumed: false };
    memory.set(k, { at: Date.now(), value });
    if (memory.size > 500) {
      const now = Date.now();
      for (const [mk, mv] of memory) if (now - mv.at > TTL_MS) memory.delete(mk);
    }
    return value;
  } catch {
    const value: TravelEstimate = { minutes: fallback, assumed: true, reason: "unresolvable" };
    memory.set(k, { at: Date.now() - (TTL_MS - FAIL_TTL_MS), value });
    return value;
  }
}
