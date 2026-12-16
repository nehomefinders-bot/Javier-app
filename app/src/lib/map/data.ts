import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { geocode } from "@/lib/mileage/geo";
import { formatTime12 } from "@/lib/time12";
import { DEMO_FALL_RIVER, type LiveMapData, type MapPosition, type MapStop, type RouteLine } from "./types";

const TZ = "America/New_York";
const UA = "JavierRosaPhotography-LiveMap/1.0 (+https://javier-dashboard-preview.vercel.app)";

const dayFmt = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });
const dayLabelFmt = new Intl.DateTimeFormat("en-US", { timeZone: TZ, weekday: "short", month: "short", day: "numeric" });


export const easternDay = (d: string | Date) => dayFmt.format(new Date(d));

export function agoLabel(iso: string, now = Date.now()): string {
  const mins = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60000));
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const h = Math.round(mins / 60);
  if (h < 24) return `${h} hr ago`;
  const d = Math.round(h / 24);
  return `${d} day${d === 1 ? "" : "s"} ago`;
}

interface ApptRow {
  id: string;
  title: string;
  service_name: string | null;
  starts_at: string;
  ends_at: string;
  address: string | null;
  status: string;
  is_demo: boolean;
  customer: { full_name: string | null } | { full_name: string | null }[] | null;
}

/** Today's + next 7 days' appointments with an address, plus all DEMO appointments with an address. */
async function loadAppointments(now: Date): Promise<ApptRow[]> {
  const db = createAdminClient();
  const from = new Date(now.getTime() - 24 * 3600_000).toISOString();
  const to = new Date(now.getTime() + 8 * 24 * 3600_000).toISOString();
  const cols = "id, title, service_name, starts_at, ends_at, address, status, is_demo, customer:customers(full_name)";
  const [windowQ, demoQ] = await Promise.all([
    db.from("appointments").select(cols).gte("starts_at", from).lte("starts_at", to)
      .neq("status", "cancelled").not("address", "is", null).order("starts_at"),
    db.from("appointments").select(cols).eq("is_demo", true)
      .neq("status", "cancelled").not("address", "is", null).order("starts_at"),
  ]);
  const byId = new Map<string, ApptRow>();
  for (const r of [...(windowQ.data ?? []), ...(demoQ.data ?? [])] as unknown as ApptRow[]) {
    if (r.address && r.address.trim()) byId.set(r.id, r);
  }
  return [...byId.values()].sort((a, b) => a.starts_at.localeCompare(b.starts_at));
}

async function loadPosition(now: Date): Promise<{ position: MapPosition; ready: boolean }> {
  const db = createAdminClient();
  const { data, error } = await db
    .from("location_pings")
    .select("lat, lng, accuracy, recorded_at, is_demo")
    .order("is_demo", { ascending: true })
    .order("recorded_at", { ascending: false })
    .limit(1);
  if (!error && data?.[0]) {
    const p = data[0];
    return {
      ready: true,
      position: {
        lat: p.lat, lng: p.lng, accuracy: p.accuracy, recorded_at: p.recorded_at,
        is_demo: p.is_demo, fallback: false, ago: agoLabel(p.recorded_at, now.getTime()),
      },
    };
  }
  const recorded = new Date(now.getTime() - 6 * 60000).toISOString();
  return {
    ready: !error,
    position: { ...DEMO_FALL_RIVER, accuracy: null, recorded_at: recorded, is_demo: true, fallback: true, ago: agoLabel(recorded, now.getTime()) },
  };
}

/** Geocode with the shared mileage cache. Uncached addresses are looked up one at a time. */
async function locate(stops: { address: string }[]): Promise<Map<string, { lat: number; lng: number }>> {
  const out = new Map<string, { lat: number; lng: number }>();
  const unique = [...new Set(stops.map((s) => s.address.trim()))];
  for (const addr of unique.slice(0, 25)) {
    try {
      const p = await geocode(addr);
      out.set(addr, { lat: p.lat, lng: p.lon });
    } catch {
      /* leave unmapped */
    }
  }
  return out;
}

const routeCache = new Map<string, RouteLine>();

async function drivingRoute(a: { lat: number; lng: number }, b: { lat: number; lng: number }): Promise<RouteLine> {
  const key = [a.lng, a.lat, b.lng, b.lat].map((n) => n.toFixed(4)).join(",");
  const hit = routeCache.get(key);
  if (hit) return hit;
  let line: RouteLine;
  try {
    const url = `https://router.project-osrm.org/route/v1/driving/${a.lng},${a.lat};${b.lng},${b.lat}?overview=full&geometries=geojson`;
    const res = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(7000), cache: "no-store" });
    if (!res.ok) throw new Error(`OSRM ${res.status}`);
    const j = (await res.json()) as { routes?: { distance: number; duration: number; geometry: { coordinates: [number, number][] } }[] };
    const r = j.routes?.[0];
    if (!r) throw new Error("no route");
    line = {
      coordinates: r.geometry.coordinates,
      miles: Math.round((r.distance / 1609.344) * 10) / 10,
      minutes: Math.max(1, Math.round(r.duration / 60)),
      source: "osrm",
    };
  } catch {
    line = { coordinates: [[a.lng, a.lat], [b.lng, b.lat]], miles: null, minutes: null, source: "straight" };
  }
  routeCache.set(key, line);
  if (routeCache.size > 200) routeCache.clear();
  return line;
}

export async function getLiveMapData(): Promise<LiveMapData> {
  const now = new Date();
  const today = easternDay(now);
  const [appts, pos] = await Promise.all([loadAppointments(now), loadPosition(now)]);
  const geo = await locate(appts.map((a) => ({ address: a.address! })));

  const stops: MapStop[] = appts.map((a, i) => {
    const g = geo.get(a.address!.trim());
    const cust = Array.isArray(a.customer) ? a.customer[0] : a.customer;
    const day = easternDay(a.starts_at);
    const done = a.status === "completed" || new Date(a.ends_at).getTime() < now.getTime();
    return {
      id: a.id,
      n: i + 1,
      title: a.title,
      client: cust?.full_name ?? null,
      service: a.service_name,
      address: a.address!.trim(),
      starts_at: a.starts_at,
      ends_at: a.ends_at,
      day: day === today ? "Today" : dayLabelFmt.format(new Date(a.starts_at)),
      time: formatTime12(a.starts_at),
      when: "",
      lat: g?.lat ?? null,
      lng: g?.lng ?? null,
      state: done ? "completed" : "upcoming",
      is_demo: a.is_demo,
      status: a.status,
    };
  });
  for (const s of stops) s.when = `${s.day} · ${s.time}`;

  // Next shoot: first not-completed stop that is today or later (past uncompleted requests are skipped).
  const next = stops.find((s) => s.state !== "completed" && easternDay(s.starts_at) >= today) ?? null;
  if (next) next.state = "next";
  // Number pins in time order within the shown set.
  stops.forEach((s, i) => (s.n = i + 1));

  let route: RouteLine | null = null;
  if (next && next.lat != null && next.lng != null) {
    route = await drivingRoute(pos.position, { lat: next.lat, lng: next.lng });
  }

  // Dotted line: the rest of the next shoot's day, from the next shoot onward.
  const dayRoute: [number, number][] = [];
  if (next) {
    const nd = easternDay(next.starts_at);
    for (const s of stops) {
      if (easternDay(s.starts_at) !== nd || s.starts_at < next.starts_at) continue;
      if (s.lat != null && s.lng != null) dayRoute.push([s.lng, s.lat]);
    }
  }

  return {
    now: now.toISOString(),
    today,
    position: pos.position,
    stops,
    next_id: next?.id ?? null,
    route_to_next: route,
    day_route: dayRoute,
    unmapped: stops.filter((s) => s.lat == null).map((s) => ({ id: s.id, title: s.title, address: s.address })),
    location_table_ready: pos.ready,
  };
}
