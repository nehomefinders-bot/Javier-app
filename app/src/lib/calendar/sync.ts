import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { parseIcs } from "@/lib/mileage/ics";
import { getCalendarConfig } from "./config";
import { listEvents, type GEvent } from "./google";
import { baseTitle, pushAppointment } from "./appointments";
import type { CalendarSyncSummary } from "./types";

/**
 * Two-way sync between the appointments table and the connected Google
 * Calendar (TEMP: New England Home Finders' calendar).
 *
 *  1. Push: appointments changed in the dashboard (sync_state pending/error)
 *     are written to Google (insert or update; never deleted - a cancelled
 *     appointment stays as "CANCELLED – ..." and shows as free time).
 *  2. Pull: events in Google from 60 days back to a year ahead.
 *     - Events made by the dashboard (jrAppointmentId) - if someone moved or
 *       edited them in Google, the new time/place/title comes back; if they
 *       were deleted in Google the appointment is marked cancelled.
 *     - Other events (added straight in Google Calendar) become appointments
 *       with source 'google', so they show in the dashboard and feed mileage.
 *
 * In ICS (read-only) mode only step 2 runs, for events added in Google.
 */

const PAST_DAYS = 60;
const FUTURE_DAYS = 365;

function eventTimes(ev: GEvent, tz: string) {
  const s = ev.start;
  const e = ev.end;
  if (!s) return null;
  if (s.date) {
    // all-day: [date, end.date) in the calendar time zone
    const [y, m, d] = s.date.split("-").map(Number);
    const endYmd = (e?.date ?? s.date).split("-").map(Number);
    const start = zoned(y, m, d, 0, 0, tz);
    const endExclusive = zoned(endYmd[0], endYmd[1], endYmd[2], 0, 0, tz);
    const end = new Date(Math.max(start.getTime(), endExclusive.getTime() - 60000));
    return { starts_at: start.toISOString(), ends_at: end.toISOString(), all_day: true };
  }
  if (!s.dateTime) return null;
  const start = new Date(s.dateTime);
  const end = e?.dateTime ? new Date(e.dateTime) : new Date(start.getTime() + 3600000);
  return { starts_at: start.toISOString(), ends_at: end.toISOString(), all_day: false };
}

let zonedFn: ((y: number, mo: number, d: number, h: number, mi: number, s: number, tz: string) => Date) | null = null;
function zoned(y: number, m: number, d: number, h: number, mi: number, tz: string) {
  return zonedFn!(y, m, d, h, mi, 0, tz);
}

export async function syncCalendar(opts: { trigger: string }): Promise<CalendarSyncSummary> {
  zonedFn ??= (await import("@/lib/mileage/ics")).zonedToUtc;
  const cfg = getCalendarConfig();
  const db = createAdminClient();
  const summary: CalendarSyncSummary = {
    trigger: opts.trigger,
    mode: cfg.mode,
    pushed: 0,
    imported: 0,
    updated_from_calendar: 0,
    cancelled_from_calendar: 0,
    errors: [...cfg.problems],
    ran_at: new Date().toISOString(),
  };
  const now = Date.now();
  const timeMin = new Date(now - PAST_DAYS * 86400000);
  const timeMax = new Date(now + FUTURE_DAYS * 86400000);

  if (cfg.mode === "off") {
    summary.errors.push("No calendar connected yet (see Appointments > Calendar connection)");
  }

  // 1. Push local changes
  if (cfg.mode === "google") {
    const { data: pending } = await db
      .from("appointments")
      .select("id")
      .in("sync_state", ["pending", "error", "local_only"])
      .eq("is_demo", false)
      .gte("ends_at", timeMin.toISOString())
      .limit(100);
    for (const p of pending ?? []) {
      const r = await pushAppointment(p.id);
      if (r.sync_state === "synced") summary.pushed++;
      else if (r.sync_error) summary.errors.push(r.sync_error);
    }
  }

  // 2. Pull from the calendar
  type Incoming = {
    id: string;
    calendarId: string;
    appointmentId?: string;
    cancelled: boolean;
    title: string;
    location: string | null;
    updated: string | null;
    etag: string | null;
    htmlLink: string | null;
    times: { starts_at: string; ends_at: string; all_day: boolean };
  };
  let incoming: Incoming[] = [];
  try {
    if (cfg.mode === "google" && cfg.serviceAccount && cfg.calendarId) {
      const events = await listEvents(cfg.serviceAccount, cfg.calendarId, timeMin, timeMax);
      incoming = events.flatMap((ev) => {
        const times = eventTimes(ev, cfg.timezone);
        if (!times && ev.status !== "cancelled") return [];
        return [
          {
            id: ev.id,
            calendarId: cfg.calendarId!,
            appointmentId: ev.extendedProperties?.private?.jrAppointmentId,
            cancelled: ev.status === "cancelled",
            title: baseTitle(ev.summary ?? "") || "Appointment",
            location: ev.location?.trim() || null,
            updated: ev.updated ?? null,
            etag: ev.etag ?? null,
            htmlLink: ev.htmlLink ?? null,
            times: times ?? { starts_at: "", ends_at: "", all_day: false },
          },
        ];
      });
    } else if (cfg.mode === "ics" && cfg.icsUrl) {
      const res = await fetch(cfg.icsUrl.replace(/^webcal:/i, "https:"), { signal: AbortSignal.timeout(10000), cache: "no-store" });
      if (!res.ok) throw new Error(`Calendar feed answered ${res.status}`);
      incoming = parseIcs(await res.text(), cfg.timezone)
        .filter((e) => e.end >= timeMin && e.start <= timeMax)
        .map((e) => ({
          id: e.uid,
          calendarId: "ics",
          cancelled: e.status === "CANCELLED",
          title: baseTitle(e.summary) || "Appointment",
          location: e.location || null,
          updated: null,
          etag: null,
          htmlLink: null,
          times: {
            starts_at: e.start.toISOString(),
            ends_at: (e.allDay ? new Date(e.end.getTime() - 60000) : e.end).toISOString(),
            all_day: e.allDay,
          },
        }));
    }
  } catch (e) {
    summary.errors.push((e as Error).message);
  }

  for (const ev of incoming) {
    try {
      // Find the linked appointment
      let q = db.from("appointments").select("id, status, sync_state, google_updated_at, title, starts_at, ends_at, address, all_day");
      q = ev.appointmentId ? q.eq("id", ev.appointmentId) : q.eq("google_calendar_id", ev.calendarId).eq("google_event_id", ev.id);
      const { data: existing } = await q.maybeSingle();

      if (!existing) {
        if (ev.cancelled || ev.appointmentId) continue;
        const { error } = await db.from("appointments").insert({
          title: ev.title.slice(0, 250),
          ...ev.times,
          address: ev.location,
          status: "scheduled",
          source: "google",
          google_calendar_id: ev.calendarId,
          google_event_id: ev.id,
          google_etag: ev.etag,
          google_updated_at: ev.updated,
          google_html_link: ev.htmlLink,
          sync_state: "synced",
          synced_at: new Date().toISOString(),
        });
        if (!error) summary.imported++;
        continue;
      }

      // Local edits waiting to be pushed win over the calendar copy
      if (existing.sync_state === "pending") continue;
      const changedInCalendar =
        cfg.mode === "ics" ||
        !existing.google_updated_at ||
        (ev.updated && new Date(ev.updated).getTime() > new Date(existing.google_updated_at).getTime() + 1000);
      if (!changedInCalendar) continue;

      if (ev.cancelled) {
        if (existing.status !== "cancelled" && existing.status !== "completed") {
          await db
            .from("appointments")
            .update({ status: "cancelled", sync_state: "synced", google_updated_at: ev.updated, synced_at: new Date().toISOString() })
            .eq("id", existing.id);
          summary.cancelled_from_calendar++;
        }
        continue;
      }
      const patch: Record<string, unknown> = {};
      if (ev.times.starts_at && ev.times.starts_at !== new Date(existing.starts_at).toISOString()) patch.starts_at = ev.times.starts_at;
      if (ev.times.ends_at && ev.times.ends_at !== new Date(existing.ends_at).toISOString()) patch.ends_at = ev.times.ends_at;
      if (ev.times.all_day !== existing.all_day) patch.all_day = ev.times.all_day;
      if ((ev.location ?? null) !== (existing.address ?? null)) patch.address = ev.location;
      if (ev.title && ev.title !== existing.title) patch.title = ev.title.slice(0, 250);
      const meta = {
        google_updated_at: ev.updated,
        google_etag: ev.etag,
        google_html_link: ev.htmlLink,
        sync_state: "synced",
        synced_at: new Date().toISOString(),
      };
      await db.from("appointments").update({ ...patch, ...meta }).eq("id", existing.id);
      if (Object.keys(patch).length) summary.updated_from_calendar++;
    } catch (e) {
      summary.errors.push((e as Error).message);
    }
  }

  await db
    .from("calendar_sync_state")
    .update({ last_synced_at: summary.ran_at, last_summary: summary, updated_at: summary.ran_at })
    .eq("id", 1);
  return summary;
}

export async function getLastCalendarSync(): Promise<CalendarSyncSummary | null> {
  const db = createAdminClient();
  const { data } = await db.from("calendar_sync_state").select("last_summary").eq("id", 1).maybeSingle();
  return (data?.last_summary as CalendarSyncSummary | null) ?? null;
}
