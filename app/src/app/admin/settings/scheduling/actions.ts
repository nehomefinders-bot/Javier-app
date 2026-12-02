"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import {
  clearSchedulingCache,
  parseDaysOff,
  parseHours,
  updateSchedulingSettings,
  type DayHours,
  type DayOffRange,
} from "@/lib/scheduling/settings";

const PAGE = "/admin/settings/scheduling";

const int = (min: number, max: number) =>
  z.preprocess((v) => (v === "" || v === null || v === undefined ? undefined : Number(v)), z.number().int().min(min).max(max));

const schema = z.object({
  timezone: z.string().trim().min(1).max(80),
  buffer_minutes: int(0, 24 * 60),
  slot_interval_minutes: int(5, 240),
  default_travel_minutes: int(0, 24 * 60),
  use_google_maps: z.preprocess((v) => v === "on" || v === "true" || v === true, z.boolean()),
  google_routes_daily_cap: int(0, 100_000),
  online_booking_window_days: int(1, 365),
  max_travel_miles: z.preprocess((v) => {
    const s = String(v ?? "").trim();
    if (!s) return null;
    const n = Number(s);
    return n;
  }, z.number().min(0).max(10_000).nullable()),
});

function fail(msg: string): never {
  redirect(`${PAGE}?error=${encodeURIComponent(msg)}`);
}

function hoursFromForm(fd: FormData): Record<number, DayHours> {
  const hours: Record<number, DayHours> = {};
  for (let d = 0; d <= 6; d++) {
    const openDay = fd.get(`open_${d}`) === "on" || fd.get(`open_${d}`) === "true";
    const open = String(fd.get(`start_${d}`) ?? "09:00");
    const close = String(fd.get(`end_${d}`) ?? "17:00");
    hours[d] = openDay ? { open, close } : null;
    if (openDay && open >= close) fail(`${["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"][d]} close time must be after open time`);
  }
  return parseHours(Object.fromEntries(Object.entries(hours).map(([k, v]) => [k, v])));
}

function daysOffFromForm(fd: FormData): DayOffRange[] {
  const existing = parseDaysOff(JSON.parse(String(fd.get("days_off") || "[]")));
  const remove = String(fd.get("remove_day_off") ?? "");
  const kept = remove
    ? existing.filter((r) => `${r.start}:${r.end}` !== remove)
    : existing;
  const start = String(fd.get("add_start") ?? "").trim();
  const end = String(fd.get("add_end") ?? "").trim() || start;
  if (start) {
    const added = parseDaysOff([{ start, end }]);
    if (!added.length) fail("Check the day-off dates (use YYYY-MM-DD, and the end cannot be before the start)");
    const key = `${added[0].start}:${added[0].end}`;
    if (!kept.some((r) => `${r.start}:${r.end}` === key)) kept.push(added[0]);
  }
  kept.sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end));
  return kept;
}

export async function saveScheduling(formData: FormData) {
  await requireAdmin();
  const parsed = schema.safeParse({
    timezone: formData.get("timezone"),
    buffer_minutes: formData.get("buffer_minutes"),
    slot_interval_minutes: formData.get("slot_interval_minutes"),
    default_travel_minutes: formData.get("default_travel_minutes"),
    use_google_maps: formData.get("use_google_maps"),
    google_routes_daily_cap: formData.get("google_routes_daily_cap"),
    max_travel_miles: formData.get("max_travel_miles"),
    online_booking_window_days: formData.get("online_booking_window_days"),
  });
  if (!parsed.success) fail(parsed.error.issues[0]?.message ?? "Check the scheduling fields");
  try {
    await updateSchedulingSettings({
      ...parsed.data,
      hours: hoursFromForm(formData),
      days_off: daysOffFromForm(formData),
    });
  } catch (e) {
    console.error(e);
    fail("Could not save scheduling settings");
  }
  clearSchedulingCache();
  revalidatePath(PAGE);
  revalidatePath("/admin/appointments");
  redirect(`${PAGE}?saved=1`);
}
