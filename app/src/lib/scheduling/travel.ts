import "server-only";
import { geocode, haversineMiles } from "@/lib/mileage/geo";
import { getSettings as getMileageSettings } from "@/lib/mileage/data";
import { getSchedulingSettings } from "./settings";

export interface TravelWarning {
  beyond_radius: true;
  miles: number;
  limit_miles: number;
  home_address: string;
  message: string;
}

/**
 * Warning only — never blocks a booking. Uses the mileage home address and
 * the geocoder already in place for trips, compared with a straight-line
 * distance. Returns null when radius or home is unset, or geocoding fails.
 */
export async function checkTravelRadius(address?: string | null): Promise<TravelWarning | null> {
  const dest = address?.trim();
  if (!dest) return null;
  const [scheduling, mileage] = await Promise.all([getSchedulingSettings(), getMileageSettings()]);
  const limit = scheduling.max_travel_miles;
  const home = mileage.home_address?.trim() || null;
  if (limit == null || !home) return null;
  try {
    const [from, to] = await Promise.all([geocode(home), geocode(dest)]);
    const miles = Math.round(haversineMiles(from.lat, from.lon, to.lat, to.lon) * 10) / 10;
    if (miles <= limit) return null;
    return {
      beyond_radius: true,
      miles,
      limit_miles: limit,
      home_address: home,
      message: `This address is about ${miles} miles from the home base, which is over the ${limit}-mile travel radius. This is a warning only — the appointment is still saved.`,
    };
  } catch (e) {
    console.warn("travel radius check skipped", e instanceof Error ? e.message : e);
    return null;
  }
}
