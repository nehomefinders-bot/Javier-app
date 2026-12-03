import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { mapsProvider } from "./geo";
import type { MileageSettings, MonthlyMileage, PublicSettings, Trip } from "./types";
import { IRS_STANDARD } from "./types";

/**
 * Data access for the mileage tracker. Uses the service role, so call
 * these only after requireAdmin() / requireAdminOrInternal() passed.
 */

export const TRIP_COLUMNS =
  "id, trip_date, miles, from_address, to_address, purpose, notes, mode, source, source_ref, appointment_title, appointment_start, distance_provider, needs_review, review_reason, edited, is_demo, created_at, updated_at";

const num = (v: unknown) => (v == null ? null : Number(v));

export async function getSettings(): Promise<MileageSettings> {
  const db = createAdminClient();
  const { data } = await db.from("mileage_settings").select("*").eq("id", 1).maybeSingle();
  const s = data ?? {};
  return {
    home_address: s.home_address ?? null,
    starting_odometer: num(s.starting_odometer),
    odometer_year: s.odometer_year ?? null,
    rate_per_mile: Number(s.rate_per_mile ?? 0.76),
    rate_label: s.rate_label ?? IRS_STANDARD,
    timezone: s.timezone ?? "America/New_York",
    calendar_ics_url: s.calendar_ics_url ?? null,
    auto_log: s.auto_log ?? true,
    lookback_days: s.lookback_days ?? 30,
    last_synced_at: s.last_synced_at ?? null,
    last_sync_summary: s.last_sync_summary ?? null,
  };
}

export function toPublicSettings(s: MileageSettings): PublicSettings {
  const { calendar_ics_url, ...rest } = s;
  let hint: string | null = null;
  if (calendar_ics_url) {
    try {
      const u = new URL(calendar_ics_url);
      hint = `${u.host}${u.pathname.slice(0, 24)}…`;
    } catch {
      hint = "connected";
    }
  }
  return { ...rest, calendar_connected: !!calendar_ics_url, calendar_hint: hint, maps_provider: mapsProvider() };
}

export async function listTrips(year?: number): Promise<Trip[]> {
  const db = createAdminClient();
  let q = db.from("mileage_trips").select(TRIP_COLUMNS).is("deleted_at", null);
  if (year) q = q.gte("trip_date", `${year}-01-01`).lte("trip_date", `${year}-12-31`);
  const { data, error } = await q.order("trip_date", { ascending: false }).order("created_at", { ascending: false }).limit(2000);
  if (error) throw error;
  return (data ?? []).map((t) => ({ ...t, miles: Number(t.miles) })) as Trip[];
}

/**
 * Handoff 6 (Trips -> Activity overview). Monthly business miles for a
 * year, all 12 months, zero-filled. Shape agreed in docs/HANDOFFS.md.
 */
export async function getMonthlyMileage({ year }: { year: number }): Promise<MonthlyMileage[]> {
  const db = createAdminClient();
  const { data, error } = await db
    .from("mileage_monthly")
    .select("month, miles")
    .gte("month", `${year}-01`)
    .lte("month", `${year}-12`);
  if (error) throw error;
  const byMonth = new Map((data ?? []).map((r) => [r.month as string, Number(r.miles)]));
  return Array.from({ length: 12 }, (_, i) => {
    const month = `${year}-${String(i + 1).padStart(2, "0")}`;
    return { month, miles: Math.round((byMonth.get(month) ?? 0) * 10) / 10 };
  });
}
