import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { zonedToUtc } from "@/lib/mileage/ics";
import { localDate } from "@/lib/mileage/plan";
import { getCalendarConfig } from "./config";
import { listBlocks, type AvailabilityBlock } from "./blocks";
import { getServiceCatalogItem, slotLengthMinutes } from "@/lib/services";
import {
  FALLBACK_HOURS,
  getSchedulingSettings,
  hoursForDay,
  type SchedulingSettings,
} from "@/lib/scheduling/settings";

/**
 * Recommended booking slots. A time is unavailable when it is outside
 * working hours, falls on a day off, overlaps an availability block, or
 * overlaps a scheduled (or completed, still on the day) appointment — including
 * the default buffer after each job. Requested all-day inquiry holds do not
 * block a clock time. Cancelled appointments do not block.
 *
 * Hours, days off, the gap between jobs, and the start interval come from
 * Settings > Scheduling (public.scheduling_settings). Slot length is the
 * service duration (or the minutes query) plus that service's prep buffer.
 */

export type SlotReason = "outside_hours" | "blocked" | "conflict";

export interface TimeSpan {
  start: Date;
  end: Date;
  allDay?: boolean;
  source: "hours" | "block" | "appointment";
  label?: string;
}

/** @deprecated Hours now live in scheduling settings. Kept as a fallback only. */
export const DEFAULT_HOURS = FALLBACK_HOURS;
export const DEFAULT_DURATION_MIN = 60;
/** @deprecated Use scheduling_settings.slot_interval_minutes. */
export const SLOT_INTERVAL_MIN = 30;

const overlaps = (a0: Date, a1: Date, b0: Date, b1: Date) => a0 < b1 && b0 < a1;

function at(ymd: string, hm: string, tz: string) {
  const [y, m, d] = ymd.split("-").map(Number);
  const [h, mi] = hm.split(":").map(Number);
  return zonedToUtc(y, m, d, h, mi, 0, tz);
}

export function workingWindowFor(
  ymd: string,
  tz: string,
  settings: SchedulingSettings,
): { start: Date; end: Date } | null {
  const hours = hoursForDay(settings, ymd, tz);
  if (!hours) return null;
  const start = at(ymd, hours.open, tz);
  const end = at(ymd, hours.close, tz);
  if (!(end > start)) return null;
  return { start, end };
}

export async function workingWindow(ymd: string, tz?: string): Promise<{ start: Date; end: Date } | null> {
  const settings = await getSchedulingSettings();
  return workingWindowFor(ymd, tz ?? settings.timezone, settings);
}

export function spanReasons(
  start: Date,
  end: Date,
  ymd: string,
  tz: string,
  busy: TimeSpan[],
  settings: SchedulingSettings,
): SlotReason[] {
  const reasons = new Set<SlotReason>();
  const window = workingWindowFor(ymd, tz, settings);
  if (!window || start < window.start || end > window.end) reasons.add("outside_hours");
  for (const b of busy) {
    if (!overlaps(start, end, b.start, b.end)) continue;
    reasons.add(b.source === "block" ? "blocked" : "conflict");
  }
  return [...reasons];
}

export async function busySpans(from: Date, to: Date, tz: string, exceptId?: string, bufferMinutes = 0): Promise<TimeSpan[]> {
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
  const bufferMs = Math.max(0, bufferMinutes) * 60_000;
  for (const a of appts ?? []) {
    if (exceptId && a.id === exceptId) continue;
    const end = new Date(a.ends_at);
    out.push({
      start: new Date(a.starts_at),
      end: bufferMs && !a.all_day ? new Date(end.getTime() + bufferMs) : end,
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
  const settings = await getSchedulingSettings();
  const tz = opts.tz ?? settings.timezone ?? getCalendarConfig().timezone;
  const ymd = localDate(opts.startsAt, tz);
  const busy = await busySpans(opts.startsAt, opts.endsAt, tz, opts.exceptId, settings.buffer_minutes);
  const reasons = spanReasons(opts.startsAt, opts.endsAt, ymd, tz, busy, settings);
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
  serviceId?: string;
  tz?: string;
}): Promise<{
  date: string;
  duration_minutes: number;
  timezone: string;
  slots: RecommendedSlot[];
  closed: boolean;
  service_id: string | null;
  prep_buffer_minutes: number;
  buffer_minutes: number;
}> {
  const settings = await getSchedulingSettings();
  const tz = opts.tz ?? settings.timezone ?? getCalendarConfig().timezone;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(opts.date)) throw Object.assign(new Error("Date must be YYYY-MM-DD"), { status: 422 });

  let prep = 0;
  let jobMin = opts.durationMin;
  if (opts.serviceId) {
    const service = await getServiceCatalogItem(opts.serviceId);
    if (!service) throw Object.assign(new Error("Service not found"), { status: 404 });
    prep = service.prep_buffer_minutes;
    if (jobMin == null) jobMin = service.duration_minutes || DEFAULT_DURATION_MIN;
  }
  const duration = slotLengthMinutes({ durationMinutes: jobMin ?? DEFAULT_DURATION_MIN, prepBufferMinutes: prep });
  const window = workingWindowFor(opts.date, tz, settings);
  if (!window) {
    return {
      date: opts.date,
      duration_minutes: duration,
      timezone: tz,
      slots: [],
      closed: true,
      service_id: opts.serviceId ?? null,
      prep_buffer_minutes: prep,
      buffer_minutes: settings.buffer_minutes,
    };
  }
  const busy = await busySpans(window.start, window.end, tz, undefined, settings.buffer_minutes);
  const interval = settings.slot_interval_minutes || SLOT_INTERVAL_MIN;
  const slots: RecommendedSlot[] = [];
  for (let t = window.start.getTime(); t + duration * 60000 <= window.end.getTime(); t += interval * 60000) {
    const start = new Date(t);
    const end = new Date(t + duration * 60000);
    if (spanReasons(start, end, opts.date, tz, busy, settings).length === 0) {
      slots.push({ starts_at: start.toISOString(), ends_at: end.toISOString() });
    }
  }
  return {
    date: opts.date,
    duration_minutes: duration,
    timezone: tz,
    slots,
    closed: false,
    service_id: opts.serviceId ?? null,
    prep_buffer_minutes: prep,
    buffer_minutes: settings.buffer_minutes,
  };
}

export function blockToBusy(b: AvailabilityBlock): TimeSpan {
  return { start: new Date(b.starts_at), end: new Date(b.ends_at), allDay: b.all_day, source: "block", label: b.title };
}
