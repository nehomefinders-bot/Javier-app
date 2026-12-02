import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { parseGoogleDuration } from "@/lib/travel/types";
import { normalizeAddress } from "./normalize";

export { normalizeAddress };
/**
 * Driving distance between two addresses.
 *  - GOOGLE_MAPS_API_KEY set  -> Google Routes API (computeRoutes), per the Technical Scope.
 *  - otherwise                -> free, keyless OpenStreetMap stack:
 *                                US Census geocoder (Nominatim / Photon as backups)
 *                                + OSRM (driving route on OpenStreetMap roads).
 * Every result is cached per address pair (P4: keep API costs down).
 */

const UA = "JavierRosaPhotography-Mileage/1.0 (+https://javier-dashboard-preview.vercel.app)";
const METERS_PER_MILE = 1609.344;

/** True when a Maps key is present. Never log or return the key value. */
export const mapsKeyConfigured = (): boolean => Boolean(process.env.GOOGLE_MAPS_API_KEY?.trim());

export const mapsProvider = (): "google" | "openstreetmap" =>
  mapsKeyConfigured() ? "google" : "openstreetmap";

export interface Leg {
  miles: number;
  seconds: number | null;
  provider: string;
}

async function fetchJson(url: string, init?: RequestInit, timeoutMs = 8000) {
  const res = await fetch(url, {
    ...init,
    headers: { "User-Agent": UA, Accept: "application/json", ...(init?.headers ?? {}) },
    signal: AbortSignal.timeout(timeoutMs),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`${new URL(url).host} answered ${res.status}`);
  return res.json();
}

export interface GeoPoint {
  lat: number;
  lon: number;
  label: string | null;
}

export async function geocode(address: string): Promise<GeoPoint> {
  const key = normalizeAddress(address);
  const db = createAdminClient();
  const { data: hit } = await db
    .from("mileage_geocode_cache")
    .select("lat, lon, label")
    .eq("query_key", key)
    .maybeSingle();
  if (hit) return hit as GeoPoint;

  let point: GeoPoint | null = null;
  let provider = "census";
  // 1) US Census geocoder: free, keyless, precise for US street addresses.
  try {
    const q = new URLSearchParams({ address, benchmark: "Public_AR_Current", format: "json" });
    const j = (await fetchJson(`https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?${q}`)) as {
      result?: { addressMatches?: { matchedAddress: string; coordinates: { x: number; y: number } }[] };
    };
    const m = j.result?.addressMatches?.[0];
    if (m) point = { lat: m.coordinates.y, lon: m.coordinates.x, label: m.matchedAddress };
  } catch {
    /* fall through to OpenStreetMap */
  }
  // 2) OpenStreetMap Nominatim, 3) Photon.
  if (!point) {
    try {
      provider = "nominatim";
    const q = new URLSearchParams({ q: address, format: "jsonv2", limit: "1", countrycodes: "us" });
    const rows = (await fetchJson(`https://nominatim.openstreetmap.org/search?${q}`)) as {
      lat: string;
      lon: string;
      display_name: string;
    }[];
      if (rows[0]) point = { lat: +rows[0].lat, lon: +rows[0].lon, label: rows[0].display_name };
    } catch {
      /* fall through to Photon */
    }
  }
  if (!point) {
    provider = "photon";
    const q = new URLSearchParams({ q: address, limit: "1" });
    const j = (await fetchJson(`https://photon.komoot.io/api/?${q}`)) as {
      features: { geometry: { coordinates: [number, number] }; properties: Record<string, string> }[];
    };
    const f = j.features?.[0];
    if (f) {
      const p = f.properties;
      point = {
        lon: f.geometry.coordinates[0],
        lat: f.geometry.coordinates[1],
        label: [p.housenumber && p.street ? `${p.housenumber} ${p.street}` : p.name, p.city, p.state]
          .filter(Boolean)
          .join(", "),
      };
    }
  }
  if (!point) throw new Error(`Address not found: ${address}`);
  await db
    .from("mileage_geocode_cache")
    .upsert({ query_key: key, lat: point.lat, lon: point.lon, label: point.label, provider });
  return point;
}

export async function reverseGeocode(lat: number, lon: number): Promise<string | null> {
  if (process.env.GOOGLE_MAPS_API_KEY) {
    try {
      const q = new URLSearchParams({ latlng: `${lat},${lon}`, key: process.env.GOOGLE_MAPS_API_KEY });
      const j = (await fetchJson(`https://maps.googleapis.com/maps/api/geocode/json?${q}`)) as {
        results?: { formatted_address: string }[];
      };
      if (j.results?.[0]) return j.results[0].formatted_address;
    } catch {
      /* fall back to OSM */
    }
  }
  const q = new URLSearchParams({ lat: String(lat), lon: String(lon), format: "jsonv2", zoom: "18" });
  const j = (await fetchJson(`https://nominatim.openstreetmap.org/reverse?${q}`)) as {
    display_name?: string;
    address?: Record<string, string>;
  };
  const a = j.address ?? {};
  const short = [
    [a.house_number, a.road].filter(Boolean).join(" "),
    a.city ?? a.town ?? a.village ?? a.hamlet,
    a.state,
  ]
    .filter(Boolean)
    .join(", ");
  return short || j.display_name || null;
}

/** Traffic-unaware Compute Routes (cheapest SKU). Field mask is duration + distance only. */
export async function googleRoutesLeg(from: string, to: string): Promise<Leg> {
  const key = process.env.GOOGLE_MAPS_API_KEY?.trim();
  if (!key) throw new Error("Google Maps key is not configured");
  const j = (await fetchJson(
    "https://routes.googleapis.com/directions/v2:computeRoutes",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": key,
        "X-Goog-FieldMask": "routes.duration,routes.distanceMeters",
      },
      body: JSON.stringify({
        origin: { address: from },
        destination: { address: to },
        travelMode: "DRIVE",
        routingPreference: "TRAFFIC_UNAWARE",
        units: "IMPERIAL",
      }),
    },
    8000,
  )) as { routes?: { distanceMeters?: number; duration?: string }[] };
  const r = j.routes?.[0];
  if (!r || r.distanceMeters == null) throw new Error("Google found no driving route");
  return {
    miles: r.distanceMeters / METERS_PER_MILE,
    seconds: parseGoogleDuration(r.duration),
    provider: "google",
  };
}

export async function osrmLeg(from: GeoPoint, to: GeoPoint): Promise<Leg> {
  const url = `https://router.project-osrm.org/route/v1/driving/${from.lon},${from.lat};${to.lon},${to.lat}?overview=false`;
  const j = (await fetchJson(url)) as { code: string; routes?: { distance: number; duration: number }[] };
  const r = j.routes?.[0];
  if (j.code !== "Ok" || !r) throw new Error("No driving route found");
  return { miles: r.distance / METERS_PER_MILE, seconds: r.duration, provider: "osrm" };
}

export async function osrmAddressLeg(from: string, to: string): Promise<Leg> {
  return osrmLeg(await geocode(from), await geocode(to));
}

/** Driving miles from one address to another. Uses the P4 travel service (cache, cap, fallback). */
export async function drivingLeg(from: string, to: string): Promise<Leg> {
  const { routeBetween } = await import("@/lib/travel/adapter");
  const r = await routeBetween(from, to, { allowDefault: false });
  if (r.source === "default") throw new Error("No driving route found");
  return {
    miles: (r.meters ?? 0) / METERS_PER_MILE,
    seconds: r.seconds,
    provider: r.source === "same_address" ? "same-address" : r.source,
  };
}

/** Great-circle distance, used by the live GPS tracker. */
export function haversineMiles(lat1: number, lon1: number, lat2: number, lon2: number) {
  const R = 3958.8;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}
