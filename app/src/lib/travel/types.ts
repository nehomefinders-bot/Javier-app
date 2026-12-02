export type TravelSource = "google" | "osrm" | "default" | "same_address";

export type TravelReason =
  | "missing_address"
  | "unresolvable"
  | "same_address"
  | "cap"
  | "no_key"
  | "disabled"
  | "error";

export interface TravelResult {
  minutes: number;
  seconds: number;
  meters: number | null;
  source: TravelSource;
  assumed: boolean;
  cached: boolean;
  reason?: TravelReason;
}

export interface CacheRow {
  origin_key: string;
  dest_key: string;
  meters: number;
  seconds: number | null;
  provider: string;
  fetched_at: string; // ISO
}

export const ROUTE_CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const DEFAULT_DAILY_CAP = 200;
export const GOOGLE_TIMEOUT_MS = 8000;
export const GOOGLE_CONCURRENCY = 2;

export const SOURCE_LABEL: Record<TravelSource, string> = {
  google: "Google",
  osrm: "OSRM",
  default: "default",
  same_address: "same address",
};

export function cacheIsFresh(fetchedAt: string | Date, now = Date.now(), ttlMs = ROUTE_CACHE_TTL_MS): boolean {
  const t = typeof fetchedAt === "string" ? new Date(fetchedAt).getTime() : fetchedAt.getTime();
  if (!Number.isFinite(t)) return false;
  return now - t < ttlMs;
}

export function shouldCallGoogle(opts: {
  hasKey: boolean;
  useGoogle: boolean;
  callsSoFar: number;
  cap: number;
}): boolean {
  if (!opts.hasKey || !opts.useGoogle) return false;
  if (opts.cap <= 0) return false;
  return opts.callsSoFar < opts.cap;
}

export function minutesFromSeconds(seconds: number | null | undefined, miles?: number | null): number {
  if (seconds != null && Number.isFinite(seconds)) return Math.max(0, Math.ceil(seconds / 60));
  if (miles != null && Number.isFinite(miles) && miles >= 0) return Math.max(0, Math.ceil((miles / 30) * 60));
  return 0;
}

/** Parse a Google Routes duration ("123s") or a numeric second count. */
export function parseGoogleDuration(raw: string | number | null | undefined): number | null {
  if (raw == null) return null;
  if (typeof raw === "number" && Number.isFinite(raw)) return raw;
  const m = String(raw).trim().match(/^([0-9]+(?:\.[0-9]+)?)\s*s$/i);
  if (m) return parseFloat(m[1]);
  const n = parseFloat(String(raw));
  return Number.isFinite(n) ? n : null;
}

export interface LiveRoute {
  meters: number;
  seconds: number;
  provider: "google" | "osrm";
}
