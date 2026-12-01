import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { drivingLeg } from "./geo";
import { looksLikeAddress, parseIcs } from "./ics";
import { planTrips } from "./plan";
import { getSettings } from "./data";
import type { CompletedAppointment, SyncSummary } from "./types";

/**
 * Auto-logging: turns every COMPLETED appointment with an address into a
 * mileage trip, measured with Maps driving distance.
 *
 * Appointment sources (any that are available are merged):
 *  1. "calendar"    - the shoot calendar's iCal feed (Settings > calendar feed URL).
 *  2. "appointment" - the appointments table (P6): completed appointments, and
 *                     confirmed ones that are already over, with an address.
 *                     It includes events synced from the connected Google
 *                     Calendar (TEMP: New England Home Finders' calendar).
 *  3. "webhook"     - POST /api/mileage/appointment-complete (P6 "mark complete",
 *                     a GoHighLevel workflow webhook, or any other system).
 *
 * Runs from the daily Vercel cron, whenever the Mileage page opens, and
 * from the "Sync now" button. Re-running is safe: trips are keyed by
 * (source, appointment id), so nothing is logged twice, and trips a
 * person edited or removed are never overwritten.
 */

async function fromCalendar(url: string, tz: string, since: Date, now: Date): Promise<CompletedAppointment[]> {
  const res = await fetch(url.replace(/^webcal:/i, "https:"), {
    signal: AbortSignal.timeout(10000),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Calendar feed answered ${res.status}`);
  const events = parseIcs(await res.text(), tz);
  return events
    .filter((e) => !e.allDay && e.status !== "CANCELLED" && e.end <= now && e.end >= since)
    .filter((e) => looksLikeAddress(e.location))
    .map((e) => ({
      source: "calendar" as const,
      ref: e.uid,
      title: e.summary || "Appointment",
      address: e.location,
      starts_at: e.start.toISOString(),
      ends_at: e.end.toISOString(),
    }));
}

async function fromAppointmentsTable(since: Date, now: Date): Promise<CompletedAppointment[] | null> {
  const db = createAdminClient();
  const { data, error } = await db
    .from("appointments")
    .select("id, title, service_name, starts_at, ends_at, address, status, all_day")
    .gte("ends_at", since.toISOString())
    .lte("ends_at", now.toISOString())
    // completed, or confirmed and already over (synced Google Calendar events)
    .in("status", ["completed", "scheduled"])
    .eq("all_day", false)
    .limit(500);
  if (error) return null; // P6 not built yet (table or columns missing)
  return (data ?? [])
    .filter((a) => a.address && looksLikeAddress(String(a.address)))
    .map((a) => ({
      source: "appointment" as const,
      ref: String(a.id),
      title: a.title ?? a.service_name ?? "Appointment",
      address: String(a.address),
      starts_at: new Date(a.starts_at).toISOString(),
      ends_at: new Date(a.ends_at ?? a.starts_at).toISOString(),
    }));
}

async function fromWebhookTrips(since: Date): Promise<CompletedAppointment[]> {
  const db = createAdminClient();
  const { data } = await db
    .from("mileage_trips")
    .select("source_ref, appointment_title, appointment_start, appointment_end, appointment_address")
    .eq("source", "webhook")
    .gte("appointment_start", since.toISOString())
    .not("appointment_address", "is", null);
  return (data ?? []).map((t) => ({
    source: "webhook" as const,
    ref: t.source_ref,
    title: t.appointment_title ?? "Appointment",
    address: t.appointment_address,
    starts_at: new Date(t.appointment_start).toISOString(),
    ends_at: new Date(t.appointment_end ?? t.appointment_start).toISOString(),
  }));
}

export async function syncMileage(opts: { trigger: string; extra?: CompletedAppointment[]; skipCalendar?: boolean } = { trigger: "manual" }) {
  const settings = await getSettings();
  const db = createAdminClient();
  const now = new Date();
  const since = new Date(now.getTime() - settings.lookback_days * 86400000);
  const summary: SyncSummary = {
    ran_at: now.toISOString(),
    sources: [],
    appointments_found: 0,
    created: 0,
    updated: 0,
    skipped_edited: 0,
    needs_review: 0,
    errors: [],
  };

  if (!settings.auto_log && opts.trigger !== "webhook") {
    summary.errors.push("Auto-logging is switched off in Mileage settings");
    return summary;
  }

  const appts: CompletedAppointment[] = [...(opts.extra ?? [])];
  const { getCalendarConfig } = await import("@/lib/calendar/config");
  const calendarConnected = getCalendarConfig().mode !== "off";
  // The mileage-only feed is used only when no shared calendar is connected
  // (otherwise the same events would arrive twice).
  if (settings.calendar_ics_url && !calendarConnected) {
    try {
      appts.push(...(await fromCalendar(settings.calendar_ics_url, settings.timezone, since, now)));
      summary.sources.push("calendar");
    } catch (e) {
      summary.errors.push(`Calendar feed: ${(e as Error).message}`);
    }
  }
  // Bring in the latest from the connected Google Calendar first (TEMP: the
  // New England Home Finders calendar; see lib/calendar/config.ts)
  try {
    if (calendarConnected && !opts.skipCalendar) {
      const { syncCalendar } = await import("@/lib/calendar/sync");
      const cal = await syncCalendar({ trigger: `mileage:${opts.trigger}` });
      summary.errors.push(...cal.errors.map((e) => `Calendar: ${e}`));
    }
  } catch (e) {
    summary.errors.push(`Calendar: ${(e as Error).message}`);
  }
  const table = await fromAppointmentsTable(since, now);
  if (table) {
    appts.push(...table);
    summary.sources.push("appointments");
  }
  appts.push(...(await fromWebhookTrips(since)));
  if (appts.some((a) => a.source === "webhook")) summary.sources.push("webhook");
  summary.appointments_found = new Set(appts.map((a) => `${a.source}:${a.ref}`)).size;

  const plan = planTrips(appts, settings.home_address?.trim() || null, settings.timezone);
  const started = Date.now();

  for (const p of plan) {
    if (Date.now() - started > 45000) {
      summary.errors.push("Stopped early to stay within the time limit; the next sync continues");
      break;
    }
    const a = p.appointment;
    const { data: existing } = await db
      .from("mileage_trips")
      .select("id, edited, deleted_at, miles, needs_review, from_address")
      .eq("source", a.source)
      .eq("source_ref", a.ref)
      .maybeSingle();
    if (existing && (existing.edited || existing.deleted_at)) {
      summary.skipped_edited++;
      continue;
    }

    let miles = 0;
    let provider: string | null = null;
    let review = p.review_reason;
    try {
      for (const leg of p.legs) {
        const l = await drivingLeg(leg.from, leg.to);
        miles += l.miles;
        provider = provider && provider !== l.provider ? `${provider}+${l.provider}` : l.provider;
      }
    } catch (e) {
      review = `Couldn't measure the drive: ${(e as Error).message}`;
      miles = 0;
    }

    const row = {
      trip_date: p.trip_date,
      miles: Math.round(miles * 100) / 100,
      from_address: p.from_address ?? "Home base (not set)",
      to_address: p.to_address,
      purpose: "Photo shoot",
      mode: "auto" as const,
      source: a.source,
      source_ref: a.ref,
      appointment_title: a.title,
      appointment_start: a.starts_at,
      appointment_end: a.ends_at,
      appointment_address: a.address,
      distance_provider: provider,
      needs_review: !!review,
      review_reason: review,
    };
    if (review) summary.needs_review++;

    if (existing) {
      const changed =
        Number(existing.miles) !== row.miles ||
        existing.needs_review !== row.needs_review ||
        existing.from_address !== row.from_address;
      if (changed) {
        const { error } = await db.from("mileage_trips").update(row).eq("id", existing.id);
        if (error) summary.errors.push(error.message);
        else summary.updated++;
      }
    } else {
      const { error } = await db.from("mileage_trips").insert(row);
      if (error) summary.errors.push(error.message);
      else summary.created++;
    }
  }

  await db
    .from("mileage_settings")
    .update({ last_synced_at: now.toISOString(), last_sync_summary: { ...summary, trigger: opts.trigger } })
    .eq("id", 1);
  return summary;
}
