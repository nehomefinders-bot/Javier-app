/**
 * Travel-time fallback chain (Contract D / P4):
 *   1. Fresh cache for the normalized address pair (TTL 30 days) — never
 *      call Google again for the same pair within the TTL.
 *   2. Google Routes (computeRoutes, traffic-unaware) if a key is set, the
 *      scheduling toggle is on, and the daily cap has not been reached.
 *   3. OSRM (via the existing geocoder).
 *   4. The default travel minutes from Scheduling settings, flagged assumed.
 *
 * This module is injectable so unit tests can mock Google and the cache.
 */

import {
  cacheIsFresh,
  minutesFromSeconds,
  ROUTE_CACHE_TTL_MS,
  shouldCallGoogle,
  type CacheRow,
  type LiveRoute,
  type TravelReason,
  type TravelResult,
} from "./types";
import { normalizeAddress } from "../mileage/normalize";

export interface EstimateDeps {
  now?: () => number;
  hasKey: boolean;
  useGoogle: boolean;
  dailyCap: number;
  defaultMinutes: number;
  getCache: (originKey: string, destKey: string) => Promise<CacheRow | null>;
  putCache: (row: Omit<CacheRow, "fetched_at"> & { fetched_at?: string }) => Promise<void>;
  /** Today's call count so far (before this attempt). */
  getUsage: () => Promise<number>;
  /** Reserve one Google call. Return the new count, or -1 if capped. */
  claimGoogleCall: () => Promise<number>;
  googleRoute: (from: string, to: string) => Promise<LiveRoute>;
  osrmRoute: (from: string, to: string) => Promise<LiveRoute>;
}

function fromCache(row: CacheRow, now: number): TravelResult | null {
  if (!cacheIsFresh(row.fetched_at, now)) return null;
  const provider = row.provider === "google" ? "google" : "osrm";
  const miles = Number(row.meters) / 1609.344;
  const minutes = minutesFromSeconds(row.seconds, miles);
  return {
    minutes,
    seconds: row.seconds ?? minutes * 60,
    meters: Number(row.meters),
    source: provider,
    assumed: false,
    cached: true,
  };
}

function fromLive(route: LiveRoute): TravelResult {
  const minutes = minutesFromSeconds(route.seconds, route.meters / 1609.344);
  return {
    minutes,
    seconds: route.seconds,
    meters: route.meters,
    source: route.provider,
    assumed: false,
    cached: false,
  };
}

function asDefault(minutes: number, reason: TravelReason): TravelResult {
  return {
    minutes: Math.max(0, minutes),
    seconds: Math.max(0, minutes) * 60,
    meters: null,
    source: "default",
    assumed: true,
    cached: false,
    reason,
  };
}

export async function estimateTravel(
  fromAddress: string | null | undefined,
  toAddress: string | null | undefined,
  deps: EstimateDeps,
): Promise<TravelResult> {
  const fallback = Math.max(0, deps.defaultMinutes || 0);
  const from = fromAddress?.trim() || "";
  const to = toAddress?.trim() || "";
  if (!from || !to) return asDefault(fallback, "missing_address");
  if (normalizeAddress(from) === normalizeAddress(to)) {
    return {
      minutes: 0,
      seconds: 0,
      meters: 0,
      source: "same_address",
      assumed: false,
      cached: false,
      reason: "same_address",
    };
  }

  const originKey = normalizeAddress(from);
  const destKey = normalizeAddress(to);
  const now = deps.now ? deps.now() : Date.now();

  const cached = await deps.getCache(originKey, destKey);
  const fresh = cached ? fromCache(cached, now) : null;
  if (fresh) return fresh;

  const stale = cached
    ? {
        ...fromCache({ ...cached, fetched_at: new Date(now).toISOString() }, now)!,
        cached: true,
      }
    : null;

  const tryOsrm = async (): Promise<TravelResult> => {
    try {
      const route = await deps.osrmRoute(from, to);
      await deps.putCache({
        origin_key: originKey,
        dest_key: destKey,
        meters: route.meters,
        seconds: route.seconds,
        provider: "osrm",
        fetched_at: new Date(now).toISOString(),
      });
      return fromLive(route);
    } catch {
      if (stale && stale.source !== "default") return { ...stale, reason: "error" };
      return asDefault(fallback, "unresolvable");
    }
  };

  const usage = await deps.getUsage();
  const googleOk = shouldCallGoogle({
    hasKey: deps.hasKey,
    useGoogle: deps.useGoogle,
    callsSoFar: usage,
    cap: deps.dailyCap,
  });

  if (googleOk) {
    const claimed = await deps.claimGoogleCall();
    if (claimed >= 0) {
      try {
        const route = await deps.googleRoute(from, to);
        await deps.putCache({
          origin_key: originKey,
          dest_key: destKey,
          meters: route.meters,
          seconds: route.seconds,
          provider: "google",
          fetched_at: new Date(now).toISOString(),
        });
        return fromLive(route);
      } catch {
        return tryOsrm();
      }
    }
  }

  return tryOsrm();
}

export { ROUTE_CACHE_TTL_MS };
