import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { googleRoutesLeg, mapsKeyConfigured, osrmAddressLeg } from "@/lib/mileage/geo";
import { getSettings as getMileageSettings } from "@/lib/mileage/data";
import { getSchedulingSettings } from "@/lib/scheduling/settings";
import { estimateTravel, type EstimateDeps } from "./estimate";
import {
  DEFAULT_DAILY_CAP,
  GOOGLE_CONCURRENCY,
  type CacheRow,
  type LiveRoute,
  type TravelResult,
} from "./types";

const METERS_PER_MILE = 1609.344;

let googleChain: Promise<void> = Promise.resolve();
let googleActive = 0;

function withGoogleLimit<T>(fn: () => Promise<T>): Promise<T> {
  const run = async () => {
    while (googleActive >= GOOGLE_CONCURRENCY) {
      await googleChain;
    }
    googleActive++;
    try {
      return await fn();
    } finally {
      googleActive--;
    }
  };
  const next = googleChain.then(run, run);
  googleChain = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

function toLive(leg: { miles: number; seconds: number | null; provider: string }, kind: "google" | "osrm"): LiveRoute {
  const meters = leg.miles * METERS_PER_MILE;
  const seconds = leg.seconds != null && Number.isFinite(leg.seconds) ? Number(leg.seconds) : (leg.miles / 30) * 60;
  return { meters, seconds, provider: kind };
}

async function getCache(origin_key: string, dest_key: string): Promise<CacheRow | null> {
  const db = createAdminClient();
  const { data } = await db
    .from("mileage_route_cache")
    .select("origin_key, dest_key, meters, seconds, provider, fetched_at, created_at")
    .eq("origin_key", origin_key)
    .eq("dest_key", dest_key)
    .maybeSingle();
  if (!data) return null;
  const row = data as CacheRow & { created_at?: string };
  return {
    origin_key,
    dest_key,
    meters: Number(row.meters),
    seconds: row.seconds == null ? null : Number(row.seconds),
    provider: row.provider,
    fetched_at: row.fetched_at || row.created_at || new Date(0).toISOString(),
  };
}

async function putCache(row: Omit<CacheRow, "fetched_at"> & { fetched_at?: string }): Promise<void> {
  const db = createAdminClient();
  const fetched_at = row.fetched_at ?? new Date().toISOString();
  const { error } = await db.from("mileage_route_cache").upsert({
    origin_key: row.origin_key,
    dest_key: row.dest_key,
    meters: row.meters,
    seconds: row.seconds,
    provider: row.provider,
    fetched_at,
  });
  if (error) console.warn("route cache write failed", error.message);
}

async function usageToday(): Promise<number> {
  const db = createAdminClient();
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date());
  const { data } = await db.from("mileage_google_routes_usage").select("calls").eq("day", day).maybeSingle();
  return data?.calls ?? 0;
}

async function claimGoogleCall(cap: number): Promise<number> {
  const db = createAdminClient();
  const { data, error } = await db.rpc("claim_google_routes_call", { cap });
  if (error) {
    console.warn("google routes cap check failed; skipping Google for this request", error.message);
    return -1;
  }
  const n = typeof data === "number" ? data : Number(data);
  if (n >= 0) {
    console.info("google routes call claimed", { calls: n, cap });
  }
  return Number.isFinite(n) ? n : -1;
}

async function buildDeps(opts?: { defaultMinutes?: number }): Promise<EstimateDeps> {
  const settings = await getSchedulingSettings();
  const cap = settings.google_routes_daily_cap ?? DEFAULT_DAILY_CAP;
  return {
    hasKey: mapsKeyConfigured(),
    useGoogle: settings.use_google_maps !== false,
    dailyCap: cap,
    defaultMinutes: opts?.defaultMinutes ?? settings.default_travel_minutes,
    getCache,
    putCache,
    getUsage: usageToday,
    claimGoogleCall: () => claimGoogleCall(cap),
    googleRoute: (from, to) =>
      withGoogleLimit(async () => toLive(await googleRoutesLeg(from, to), "google")),
    osrmRoute: async (from, to) => toLive(await osrmAddressLeg(from, to), "osrm"),
  };
}

export async function routeBetween(
  from: string | null | undefined,
  to: string | null | undefined,
  opts?: { defaultMinutes?: number; allowDefault?: boolean },
): Promise<TravelResult> {
  const deps = await buildDeps({ defaultMinutes: opts?.defaultMinutes });
  const result = await estimateTravel(from, to, deps);
  if (opts?.allowDefault === false && result.source === "default") {
    return result;
  }
  return result;
}

export async function estimateTravelFromHome(to: string | null | undefined, opts?: { defaultMinutes?: number }): Promise<TravelResult & { home_address: string | null }> {
  const mileage = await getMileageSettings();
  const home = mileage.home_address?.trim() || null;
  const result = await routeBetween(home, to, { ...opts, allowDefault: true });
  return { ...result, home_address: home };
}

export async function getGoogleRoutesUsage(): Promise<{ day: string; calls: number; cap: number; keyConfigured: boolean; useGoogleMaps: boolean }> {
  const settings = await getSchedulingSettings();
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date());
  const calls = await usageToday();
  return {
    day,
    calls,
    cap: settings.google_routes_daily_cap ?? DEFAULT_DAILY_CAP,
    keyConfigured: mapsKeyConfigured(),
    useGoogleMaps: settings.use_google_maps !== false,
  };
}
