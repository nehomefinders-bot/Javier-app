import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { zonedToUtc } from "@/lib/mileage/ics";
import { localDate } from "@/lib/mileage/plan";
import { getCalendarConfig } from "./config";
import { listBlocks, type AvailabilityBlock } from "./blocks";

/**
 * Recommended booking slots. A time is unavailable when it is outside
 * working hours, overlaps an availability block, or overlaps a scheduled
 * (or completed, still on the day) appointment. Requested all-day inquiry
 * holds do not block a clock time. Cancelled appointments do not block.
 *
 * Default hours (America/New_York): Monday–Saturday 9:00–17:00, Sunday closed,
 * 30-minute starts. Change DEFAULT_HOURS if Jackie asks.
 */

export type SlotReason = "outside_hours" | "blocked" | "conflict";

export interface TimeSpan {
  start: Date;
  end: Date;
  allDay?: boolean;
  source: "hours" | "block" | "appointment";
  label?: string;
}

export const DEFAULT_HOURS: Record<number, { open: string; close: string } | null> = {
  0: null, // Sunday
  1: { open: "09:00", close: "17:00" },
  2: { open: "09:00", close: "17:00" },
  3: { open: "09:00", close: "17:00" },
  4: { open: "09:00", close: "17:00" },
  5: { open: "09:00", close: "17:00" },
  6: { open: "09:00", close: "17:00" },
};
export const SLOT_INTERVAL_MIN = 30;
export const DEFAULT_DURATION_MIN = 60;

const overlaps = (a0: Date, a1: Date, b0: Date, b1: Date) => a0 < b1 && b0 < a1;

function at(ymd: string, hm: string, tz: string) {
  const [y, m, d] = ymd.split("-").map(Number);
  const [h, mi] = hm.split(":").map(Number);
  return zonedToUtc(y, m, d, h, mi, 0, tz);
}

function weekday(ymd: string, tz: string) {
  // Noon UTC-date of the calendar day, interpret weekday in tz
  const instant = at(ymd, "12:00", tz);
  const wd = new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short" }).format(instant);
  return ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(wd);
}

export function workingWindow(ymd: string, tz: string): { start: Date; end: Date } | null {
  const hours = DEFAULT_HOURS[weekday(ymd, tz)];
  if (!hours) return null;
  return { start: at(ymd, hours.open, tz), end: at(ymd, hours.close, tz) };
}

export function spanReasons(
  start: Date,
  end: Date,
  ymd: string,
  tz: string,
  busy: TimeSpan[],
): SlotReason[] {
  const reasons = new Set<SlotReason>();
  const window = workingWindow(ymd, tz);
  if (!window || start < window.start || end > window.end) reasons.add("outside_hours");
  for (const b of busy) {
    if (!overlaps(start, end, b.start, b.end)) continue;
    reasons.add(b.source === "block" ? "blocked" : "conflict");
  }
  return [...reasons];
}

export async function busySpans(from: Date, to: Date, tz: string, exceptId?: string): Promise<TimeSpan[]> {
  const db = createAdminClient();
  const blocks = await listBlocks({ from, to });
  const { data: appts } = await db
    .from("appointments")
    .select("id, title, starts_at, ends_at, all_day, status")
    .gte("ends_at", from.toISOString())
    .lte("starts_at", to.toISOString())
    .in("status", ["scheduled", "completed"])
    .limit(1000);
  const out: TimeSpan[] = blocks.map((b) => ({
    start: new Date(b.starts_at),
    end: new Date(b.ends_at),
    allDay: b.all_day,
    source: "block",
    label: b.title,
  }));
  for (const a of appts ?? []) {
    if (exceptId && a.id === exceptId) continue;
    out.push({
      start: new Date(a.starts_at),
      end: new Date(a.ends_at),
      allDay: a.all_day,
      source: "appointment",
      label: a.title,
    });
  }
  void tz;
  return out;
}

export async function explainSlot(opts: {
  startsAt: Date;
  endsAt: Date;
  tz?: string;
  exceptId?: string;
}): Promise<{ allowed: boolean; reasons: SlotReason[] }> {
  const tz = opts.tz ?? getCalendarConfig().timezone;
  const ymd = localDate(opts.startsAt, tz);
  const busy = await busySpans(opts.startsAt, opts.endsAt, tz, opts.exceptId);
  const reasons = spanReasons(opts.startsAt, opts.endsAt, ymd, tz, busy);
  return { allowed: reasons.length === 0, reasons };
}

export interface RecommendedSlot {
  starts_at: string;
  ends_at: string;
}

/** Public recommended slots for one local day. No client names. */
export async function recommendedSlots(opts: {
  date: string; // YYYY-MM-DD
  durationMin?: number;
  tz?: string;
}): Promise<{ date: string; duration_minutes: number; timezone: string; slots: RecommendedSlot[]; closed: boolean }> {
  const tz = opts.tz ?? getCalendarConfig().timezone;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(opts.date)) throw Object.assign(new Error("Date must be YYYY-MM-DD"), { status: 422 });
  const duration = Math.min(Math.max(opts.durationMin ?? DEFAULT_DURATION_MIN, 15), 12 * 60);
  const window = workingWindow(opts.date, tz);
  if (!window) return { date: opts.date, duration_minutes: duration, timezone: tz, slots: [], closed: true };
  const busy = await busySpans(window.start, window.end, tz);
  const slots: RecommendedSlot[] = [];
  for (let t = window.start.getTime(); t + duration * 60000 <= window.end.getTime(); t += SLOT_INTERVAL_MIN * 60000) {
    const start = new Date(t);
    const end = new Date(t + duration * 60000);
    if (spanReasons(start, end, opts.date, tz, busy).length === 0) {
      slots.push({ starts_at: start.toISOString(), ends_at: end.toISOString() });
    }
  }
  return { date: opts.date, duration_minutes: duration, timezone: tz, slots, closed: false };
}

export function blockToBusy(b: AvailabilityBlock): TimeSpan {
  return { start: new Date(b.starts_at), end: new Date(b.ends_at), allDay: b.all_day, source: "block", label: b.title };
}
