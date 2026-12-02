import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCalendarConfig } from "@/lib/calendar/config";
import { zonedToUtc } from "@/lib/mileage/ics";

/** Fallback used only if the settings row is missing. Matches the old P6 defaults. */
export const FALLBACK_HOURS: Record<number, { open: string; close: string } | null> = {
  0: null,
  1: { open: "09:00", close: "17:00" },
  2: { open: "09:00", close: "17:00" },
  3: { open: "09:00", close: "17:00" },
  4: { open: "09:00", close: "17:00" },
  5: { open: "09:00", close: "17:00" },
  6: { open: "09:00", close: "17:00" },
};

export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;

export type DayHours = { open: string; close: string } | null;

export interface DayOffRange {
  start: string; // YYYY-MM-DD inclusive
  end: string;
}

export interface SchedulingSettings {
  id: 1;
  timezone: string;
  hours: Record<number, DayHours>;
  days_off: DayOffRange[];
  buffer_minutes: number;
  slot_interval_minutes: number;
  max_travel_miles: number | null;
  default_travel_minutes: number;
  use_google_maps: boolean;
  google_routes_daily_cap: number;
  notification_email: string;
  auto_confirm_online_bookings: boolean;
  online_booking_window_days: number;
  updated_at: string | null;
}

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const YMD = /^\d{4}-\d{2}-\d{2}$/;

export function parseHours(raw: unknown): Record<number, DayHours> {
  const out: Record<number, DayHours> = { ...FALLBACK_HOURS };
  if (!raw || typeof raw !== "object") return out;
  const obj = raw as Record<string, unknown>;
  for (let d = 0; d <= 6; d++) {
    const v = obj[String(d)] ?? obj[d];
    if (v == null) {
      out[d] = null;
      continue;
    }
    if (typeof v === "object" && v && "open" in v && "close" in v) {
      const open = String((v as { open: string }).open);
      const close = String((v as { close: string }).close);
      out[d] = HHMM.test(open) && HHMM.test(close) ? { open, close } : FALLBACK_HOURS[d];
    }
  }
  return out;
}

export function parseDaysOff(raw: unknown): DayOffRange[] {
  if (!Array.isArray(raw)) return [];
  const out: DayOffRange[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const start = String((item as { start?: string; date?: string }).start ?? (item as { date?: string }).date ?? "");
    const end = String((item as { end?: string }).end ?? start);
    if (YMD.test(start) && YMD.test(end) && end >= start) out.push({ start, end });
  }
  return out;
}

function normalize(row: {
  timezone?: string | null;
  hours?: unknown;
  days_off?: unknown;
  buffer_minutes?: number | null;
  slot_interval_minutes?: number | null;
  max_travel_miles?: number | string | null;
  default_travel_minutes?: number | null;
  use_google_maps?: boolean | null;
  google_routes_daily_cap?: number | null;
  notification_email?: string | null;
  auto_confirm_online_bookings?: boolean | null;
  online_booking_window_days?: number | null;
  updated_at?: string | null;
}): SchedulingSettings {
  const miles = row.max_travel_miles == null || row.max_travel_miles === "" ? null : Number(row.max_travel_miles);
  return {
    id: 1,
    timezone: row.timezone?.trim() || getCalendarConfig().timezone || "America/New_York",
    hours: parseHours(row.hours),
    days_off: parseDaysOff(row.days_off),
    buffer_minutes: Math.min(Math.max(row.buffer_minutes ?? 30, 0), 24 * 60),
    slot_interval_minutes: Math.min(Math.max(row.slot_interval_minutes ?? 30, 5), 240),
    max_travel_miles: miles != null && Number.isFinite(miles) && miles >= 0 ? miles : null,
    default_travel_minutes: Math.min(Math.max(row.default_travel_minutes ?? 30, 0), 24 * 60),
    use_google_maps: row.use_google_maps !== false,
    google_routes_daily_cap: Math.min(Math.max(row.google_routes_daily_cap ?? 200, 0), 100_000),
    notification_email: (row.notification_email ?? "nehomefinders@gmail.com").trim() || "nehomefinders@gmail.com",
    auto_confirm_online_bookings: Boolean(row.auto_confirm_online_bookings),
    online_booking_window_days: Math.min(Math.max(row.online_booking_window_days ?? 60, 1), 365),
    updated_at: row.updated_at ?? null,
  };
}

export const DEFAULT_SCHEDULING: SchedulingSettings = normalize({});

let cache: { at: number; value: SchedulingSettings } | null = null;
const CACHE_MS = 15_000;

export function clearSchedulingCache() {
  cache = null;
}

export async function getSchedulingSettings(): Promise<SchedulingSettings> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.value;
  const db = createAdminClient();
  const { data, error } = await db.from("scheduling_settings").select("*").eq("id", 1).maybeSingle();
  if (error) console.error("scheduling_settings read failed", error.message);
  const value = data ? normalize(data) : DEFAULT_SCHEDULING;
  cache = { at: Date.now(), value };
  return value;
}

export function isDayOff(ymd: string, daysOff: DayOffRange[]): boolean {
  return daysOff.some((r) => ymd >= r.start && ymd <= r.end);
}

export function weekdayIndex(ymd: string, tz: string): number {
  const [y, m, d] = ymd.split("-").map(Number);
  const instant = zonedToUtc(y, m, d, 12, 0, 0, tz);
  const wd = new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short" }).format(instant);
  return ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(wd);
}

export function hoursForDay(settings: SchedulingSettings, ymd: string, tz?: string): DayHours {
  if (isDayOff(ymd, settings.days_off)) return null;
  const idx = weekdayIndex(ymd, tz ?? settings.timezone);
  return settings.hours[idx] ?? null;
}

export async function updateSchedulingSettings(
  patch: Partial<Omit<SchedulingSettings, "id" | "updated_at">>,
): Promise<SchedulingSettings> {
  const current = await getSchedulingSettings();
  const next = normalize({
    timezone: patch.timezone ?? current.timezone,
    hours: patch.hours ?? current.hours,
    days_off: patch.days_off ?? current.days_off,
    buffer_minutes: patch.buffer_minutes ?? current.buffer_minutes,
    slot_interval_minutes: patch.slot_interval_minutes ?? current.slot_interval_minutes,
    max_travel_miles: patch.max_travel_miles === undefined ? current.max_travel_miles : patch.max_travel_miles,
    default_travel_minutes: patch.default_travel_minutes ?? current.default_travel_minutes,
    use_google_maps: patch.use_google_maps ?? current.use_google_maps,
    google_routes_daily_cap: patch.google_routes_daily_cap ?? current.google_routes_daily_cap,
    notification_email: patch.notification_email ?? current.notification_email,
    auto_confirm_online_bookings: patch.auto_confirm_online_bookings ?? current.auto_confirm_online_bookings,
    online_booking_window_days: patch.online_booking_window_days ?? current.online_booking_window_days,
  });
  const db = createAdminClient();
  const hoursJson: Record<string, DayHours> = {};
  for (let d = 0; d <= 6; d++) hoursJson[String(d)] = next.hours[d] ?? null;
  const { data, error } = await db
    .from("scheduling_settings")
    .upsert({
      id: 1,
      timezone: next.timezone,
      hours: hoursJson,
      days_off: next.days_off,
      buffer_minutes: next.buffer_minutes,
      slot_interval_minutes: next.slot_interval_minutes,
      max_travel_miles: next.max_travel_miles,
      default_travel_minutes: next.default_travel_minutes,
      use_google_maps: next.use_google_maps,
      google_routes_daily_cap: next.google_routes_daily_cap,
      notification_email: next.notification_email,
      auto_confirm_online_bookings: next.auto_confirm_online_bookings,
      online_booking_window_days: next.online_booking_window_days,
    })
    .select("*")
    .single();
  if (error) throw error;
  const value = normalize(data);
  cache = { at: Date.now(), value };
  return value;
}
