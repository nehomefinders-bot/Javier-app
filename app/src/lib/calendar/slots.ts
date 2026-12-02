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
import { slotFitsTravel } from "./gap";
import { getSettings as getMileageSettings } from "@/lib/mileage/data";
import { estimateTravelMinutes, type TravelEstimate } from "./travel-time";

/**
 * Recommended booking slots (P3 availability engine).
 *
 * A time is unavailable when it is outside working hours, falls on a day off,
 * overlaps an availability block, overlaps a scheduled or completed appointment
 * (including events synced from the connected Google Calendar into
 * `appointments`), or does not leave enough travel + buffer time before/after
 * neighboring jobs. Requested all-day inquiry holds do not block a clock time.
 * Cancelled appointments do not block.
 *
 * Gap between jobs = max(default buffer, travel time). Travel is estimated
 * both ways (previous job → new address, and new address → next job). Missing
 * or unresolvable addresses use scheduling_settings.default_travel_minutes and
 * are flagged as assumed. Hours, days off, buffers and travel defaults come
 * from Settings > Scheduling. Slot length is the service duration (or the
 * minutes query) plus that service's prep buffer.
 *
 * Slots are always computed from live data for the request (no result cache).
 */

export type SlotReason = "outside_hours" | "blocked" | "conflict" | "travel";

export interface TimeSpan {
  start: Date;
  end: Date;
  allDay?: boolean;
  source: "hours" | "block" | "appointment";
  label?: string;
}

export interface BusyJob {
  id: string;
  start: Date;
  end: Date;
  address: string | null;
  allDay: boolean;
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

/** Timed scheduled/completed neighbors around a candidate slot (not all-day). */
export function neighboringJobs(jobs: BusyJob[], slotStart: Date, slotEnd: Date, exceptId?: string) {
  void slotEnd;
  const timed = jobs
    .filter((j) => !j.allDay && j.id !== exceptId)
    .sort((a, b) => a.start.getTime() - b.start.getTime() || a.end.getTime() - b.end.getTime());
  const previous = [...timed].reverse().find((j) => j.start.getTime() < slotStart.getTime()) ?? null;
  const next = timed.find((j) => j.start.getTime() >= slotStart.getTime()) ?? null;
  return { previous, next };
}

export async function busySpans(
  from: Date,
  to: Date,
  tz: string,
  exceptId?: string,
): Promise<{ spans: TimeSpan[]; jobs: BusyJob[] }> {
  const db = createAdminClient();
  const blocks = await listBlocks({ from, to });
  const { data: appts } = await db
    .from("appointments")
    .select("id, title, starts_at, ends_at, all_day, status, address, source")
    .gte("ends_at", from.toISOString())
    .lte("starts_at", to.toISOString())
    .in("status", ["scheduled", "completed", "requested"])
    .limit(2000);
  const spans: TimeSpan[] = blocks.map((b) => ({
    start: new Date(b.starts_at),
    end: new Date(b.ends_at),
    allDay: b.all_day,
    source: "block",
    label: b.title,
  }));
  const jobs: BusyJob[] = [];
  for (const a of appts ?? []) {
    if (exceptId && a.id === exceptId) continue;
    // All-day inquiry holds do not block a clock time.
    if (a.status === "requested" && a.all_day) continue;
    const start = new Date(a.starts_at);
    const end = new Date(a.ends_at);
    spans.push({
      start,
      end,
      allDay: a.all_day,
      source: "appointment",
      label: a.title,
    });
    jobs.push({
      id: a.id,
      start,
      end,
      address: a.address ?? null,
      allDay: Boolean(a.all_day),
    });
  }
  void tz;
  return { spans, jobs };
}

async function travelFor(
  from: string | null | undefined,
  to: string | null | undefined,
  defaultMinutes: number,
  cache: Map<string, TravelEstimate>,
): Promise<TravelEstimate> {
  const k = `${from ?? ""}|${to ?? ""}`;
  const hit = cache.get(k);
  if (hit) return hit;
  const value = await estimateTravelMinutes(from, to, defaultMinutes);
  cache.set(k, value);
  return value;
}

export interface SlotTravelInfo {
  travel_minutes_before: number;
  travel_minutes_after: number;
  travel_assumed: boolean;
  travel_source_before?: TravelEstimate["source"];
  travel_source_after?: TravelEstimate["source"];
}

export async function travelCheck(opts: {
  slotStart: Date;
  slotEnd: Date;
  jobs: BusyJob[];
  address?: string | null;
  homeAddress?: string | null;
  bufferMinutes: number;
  defaultTravelMinutes: number;
  exceptId?: string;
  cache?: Map<string, TravelEstimate>;
}): Promise<{ ok: boolean; assumed: boolean; info: SlotTravelInfo }> {
  const cache = opts.cache ?? new Map();
  const { previous, next } = neighboringJobs(opts.jobs, opts.slotStart, opts.slotEnd, opts.exceptId);
  const fromPrevious = previous?.address ?? (!previous ? opts.homeAddress : null);
  const before = previous || opts.homeAddress
    ? await travelFor(fromPrevious, opts.address, opts.defaultTravelMinutes, cache)
    : { minutes: 0, assumed: false, source: "osrm" as const };
  const after = next
    ? await travelFor(opts.address, next.address, opts.defaultTravelMinutes, cache)
    : { minutes: 0, assumed: false, source: "osrm" as const };
  const ok = slotFitsTravel({
    slotStart: opts.slotStart,
    slotEnd: opts.slotEnd,
    previousEnd: previous?.end ?? null,
    nextStart: next?.start ?? null,
    travelFromPrevious: before.minutes,
    travelToNext: after.minutes,
    bufferMinutes: opts.bufferMinutes,
  });
  return {
    ok,
    assumed: Boolean(((previous || opts.homeAddress) && before.assumed) || (next && after.assumed)),
    info: {
      travel_minutes_before: before.minutes,
      travel_minutes_after: after.minutes,
      travel_assumed: Boolean(((previous || opts.homeAddress) && before.assumed) || (next && after.assumed)),
      travel_source_before: before.source,
      travel_source_after: after.source,
    },
  };
}

export async function explainSlot(opts: {
  startsAt: Date;
  endsAt: Date;
  tz?: string;
  exceptId?: string;
  address?: string | null;
}): Promise<{ allowed: boolean; reasons: SlotReason[]; travel_assumed: boolean; travel?: SlotTravelInfo }> {
  const [settings, mileage] = await Promise.all([getSchedulingSettings(), getMileageSettings()]);
  const tz = opts.tz ?? settings.timezone ?? getCalendarConfig().timezone;
  const ymd = localDate(opts.startsAt, tz);
  const padFrom = new Date(opts.startsAt.getTime() - 24 * 3600_000);
  const padTo = new Date(opts.endsAt.getTime() + 24 * 3600_000);
  const { spans, jobs } = await busySpans(padFrom, padTo, tz, opts.exceptId);
  const reasons = spanReasons(opts.startsAt, opts.endsAt, ymd, tz, spans, settings);
  const travel = await travelCheck({
    slotStart: opts.startsAt,
    slotEnd: opts.endsAt,
    jobs,
    address: opts.address,
    homeAddress: mileage.home_address,
    bufferMinutes: settings.buffer_minutes,
    defaultTravelMinutes: settings.default_travel_minutes,
    exceptId: opts.exceptId,
  });
  if (!travel.ok && !reasons.includes("conflict") && !reasons.includes("blocked")) reasons.push("travel");
  return { allowed: reasons.length === 0, reasons, travel_assumed: travel.assumed, travel: travel.info };
}

export interface RecommendedSlot {
  starts_at: string;
  ends_at: string;
  travel_minutes_before?: number;
  travel_minutes_after?: number;
  travel_assumed?: boolean;
  travel_source_before?: TravelEstimate["source"];
  travel_source_after?: TravelEstimate["source"];
}

export interface DayAvailability {
  date: string;
  duration_minutes: number;
  timezone: string;
  slots: RecommendedSlot[];
  closed: boolean;
  service_id: string | null;
  prep_buffer_minutes: number;
  buffer_minutes: number;
  default_travel_minutes: number;
  travel_assumed: boolean;
}

async function durationFor(opts: { durationMin?: number; serviceId?: string }) {
  let prep = 0;
  let jobMin = opts.durationMin;
  if (opts.serviceId) {
    const service = await getServiceCatalogItem(opts.serviceId);
    if (!service) throw Object.assign(new Error("Service not found"), { status: 404 });
    prep = service.prep_buffer_minutes;
    if (jobMin == null) jobMin = service.duration_minutes || DEFAULT_DURATION_MIN;
  }
  return { duration: slotLengthMinutes({ durationMinutes: jobMin ?? DEFAULT_DURATION_MIN, prepBufferMinutes: prep }), prep };
}

/** Public recommended slots for one local day. No client names. Always live (no stale cache). */
export async function recommendedSlots(opts: {
  date: string; // YYYY-MM-DD
  durationMin?: number;
  serviceId?: string;
  address?: string | null;
  tz?: string;
}): Promise<DayAvailability> {
  const [settings, mileage] = await Promise.all([getSchedulingSettings(), getMileageSettings()]);
  const tz = opts.tz ?? settings.timezone ?? getCalendarConfig().timezone;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(opts.date)) throw Object.assign(new Error("Date must be YYYY-MM-DD"), { status: 422 });
  const { duration, prep } = await durationFor(opts);
  const window = workingWindowFor(opts.date, tz, settings);
  const base = {
    date: opts.date,
    duration_minutes: duration,
    timezone: tz,
    service_id: opts.serviceId ?? null,
    prep_buffer_minutes: prep,
    buffer_minutes: settings.buffer_minutes,
    default_travel_minutes: settings.default_travel_minutes,
  };
  if (!window) return { ...base, slots: [], closed: true, travel_assumed: false };

  const padFrom = new Date(window.start.getTime() - 24 * 3600_000);
  const padTo = new Date(window.end.getTime() + 24 * 3600_000);
  const { spans, jobs } = await busySpans(padFrom, padTo, tz);
  const cache = new Map<string, TravelEstimate>();
  const interval = settings.slot_interval_minutes || SLOT_INTERVAL_MIN;
  const slots: RecommendedSlot[] = [];
  let anyAssumed = false;
  for (let t = window.start.getTime(); t + duration * 60000 <= window.end.getTime(); t += interval * 60000) {
    const start = new Date(t);
    const end = new Date(t + duration * 60000);
    if (spanReasons(start, end, opts.date, tz, spans, settings).length !== 0) continue;
    const travel = await travelCheck({
      slotStart: start,
      slotEnd: end,
      jobs,
      address: opts.address,
      homeAddress: mileage.home_address,
      bufferMinutes: settings.buffer_minutes,
      defaultTravelMinutes: settings.default_travel_minutes,
      cache,
    });
    if (!travel.ok) continue;
    if (travel.assumed) anyAssumed = true;
    slots.push({
      starts_at: start.toISOString(),
      ends_at: end.toISOString(),
      travel_minutes_before: travel.info.travel_minutes_before,
      travel_minutes_after: travel.info.travel_minutes_after,
      travel_assumed: travel.info.travel_assumed,
      travel_source_before: travel.info.travel_source_before,
      travel_source_after: travel.info.travel_source_after,
    });
  }
  return { ...base, slots, closed: false, travel_assumed: anyAssumed };
}

const YMD = /^\d{4}-\d{2}-\d{2}$/;
const MAX_RANGE_DAYS = 31;

function eachYmd(from: string, to: string): string[] {
  if (!YMD.test(from) || !YMD.test(to)) throw Object.assign(new Error("from and to must be YYYY-MM-DD"), { status: 422 });
  if (to < from) throw Object.assign(new Error("to must be on or after from"), { status: 422 });
  const days: string[] = [];
  let cur = from;
  while (cur <= to) {
    days.push(cur);
    const [y, m, d] = cur.split("-").map(Number);
    const next = new Date(Date.UTC(y, m - 1, d + 1));
    cur = next.toISOString().slice(0, 10);
    if (days.length > MAX_RANGE_DAYS) {
      throw Object.assign(new Error(`Please request at most ${MAX_RANGE_DAYS} days at a time`), { status: 422 });
    }
  }
  return days;
}

/** Several local days, inclusive. Same rules as recommendedSlots. Always live. */
export async function recommendedSlotsRange(opts: {
  from: string;
  to: string;
  durationMin?: number;
  serviceId?: string;
  address?: string | null;
  tz?: string;
}): Promise<{
  from: string;
  to: string;
  duration_minutes: number;
  timezone: string;
  service_id: string | null;
  prep_buffer_minutes: number;
  buffer_minutes: number;
  default_travel_minutes: number;
  days: DayAvailability[];
}> {
  const dates = eachYmd(opts.from, opts.to);
  const days: DayAvailability[] = [];
  for (const date of dates) {
    days.push(await recommendedSlots({ ...opts, date }));
  }
  const first = days[0];
  return {
    from: opts.from,
    to: opts.to,
    duration_minutes: first?.duration_minutes ?? 0,
    timezone: first?.timezone ?? getCalendarConfig().timezone,
    service_id: opts.serviceId ?? null,
    prep_buffer_minutes: first?.prep_buffer_minutes ?? 0,
    buffer_minutes: first?.buffer_minutes ?? 30,
    default_travel_minutes: first?.default_travel_minutes ?? 30,
    days,
  };
}

export function blockToBusy(b: AvailabilityBlock): TimeSpan {
  return { start: new Date(b.starts_at), end: new Date(b.ends_at), allDay: b.all_day, source: "block", label: b.title };
}
