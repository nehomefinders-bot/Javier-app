import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { localDate } from "@/lib/mileage/plan";
import { getCalendarConfig } from "./config";
import { insertEvent, patchEvent, type GEvent } from "./google";
import type { Appointment, AppointmentStatus } from "./types";

export const APPOINTMENT_COLUMNS =
  "id, title, service_name, service_id, customer_id, project_id, starts_at, ends_at, all_day, address, notes, status, source, google_event_id, google_html_link, sync_state, sync_error, synced_at, completed_at, created_at, updated_at, customer:customers(full_name, email, phone)";

export class AppointmentError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

export async function listAppointments(opts: { from: Date; to: Date }): Promise<Appointment[]> {
  const db = createAdminClient();
  const { data, error } = await db
    .from("appointments")
    .select(APPOINTMENT_COLUMNS)
    .gte("ends_at", opts.from.toISOString())
    .lte("starts_at", opts.to.toISOString())
    .order("starts_at")
    .limit(1000);
  if (error) throw error;
  return (data ?? []) as unknown as Appointment[];
}

/** Handoff 2: shared read for the dashboard, profile history and portal. */
export async function getUpcomingAppointments({ from, to, customerId }: { from: Date; to: Date; customerId?: string }) {
  const db = createAdminClient();
  let q = db
    .from("appointments")
    .select("id, project_id, customer_id, service_name, starts_at, ends_at, address, status")
    .gte("starts_at", from.toISOString())
    .lte("starts_at", to.toISOString())
    .neq("status", "cancelled")
    .order("starts_at");
  if (customerId) q = q.eq("customer_id", customerId);
  const { data, error } = await q;
  if (error) throw error;
  return data ?? [];
}

function prefix(status: AppointmentStatus) {
  return status === "requested" ? "REQUEST – " : status === "cancelled" ? "CANCELLED – " : status === "completed" ? "✓ " : "";
}
/** Strip our status prefixes when reading a title back from Google. */
export function baseTitle(summary: string) {
  return summary.replace(/^(REQUEST – |CANCELLED – |✓ )+/, "").trim();
}

function addDays(ymd: string, n: number) {
  const d = new Date(`${ymd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function toGoogleEvent(a: Appointment, tz: string, temp: boolean): Partial<GEvent> {
  const c = a.customer;
  const lines = [
    a.service_name ? `Service: ${a.service_name}` : null,
    c ? `Client: ${c.full_name}${c.phone ? ` · ${c.phone}` : ""}${c.email ? ` · ${c.email}` : ""}` : null,
    a.status === "requested" ? "Status: REQUEST from the inquiry form – not confirmed yet" : `Status: ${a.status}`,
    a.notes ? `Notes: ${a.notes}` : null,
    "",
    `Synced from Javier's dashboard (appointment ${a.id}).`,
    temp ? "TEMP: on the New England Home Finders calendar until Javier's own Google account is connected." : null,
  ].filter((l) => l !== null);
  const startDate = localDate(a.starts_at, tz);
  const endDate = localDate(a.ends_at, tz);
  return {
    summary: `${prefix(a.status)}${a.title}`.slice(0, 250),
    location: a.address ?? undefined,
    description: lines.join("\n"),
    status: a.status === "requested" ? "tentative" : "confirmed",
    transparency: a.status === "cancelled" ? "transparent" : "opaque",
    start: a.all_day ? { date: startDate } : { dateTime: new Date(a.starts_at).toISOString(), timeZone: tz },
    end: a.all_day
      ? { date: addDays(endDate > startDate ? endDate : startDate, 1) }
      : { dateTime: new Date(a.ends_at).toISOString(), timeZone: tz },
    extendedProperties: { private: { jrAppointmentId: a.id, jrApp: "javier-dashboard" } },
  };
}

/** Push one appointment to the connected Google Calendar (insert or update). */
export async function pushAppointment(id: string): Promise<Appointment> {
  const db = createAdminClient();
  const cfg = getCalendarConfig();
  const { data, error } = await db.from("appointments").select(APPOINTMENT_COLUMNS).eq("id", id).single();
  if (error || !data) throw new AppointmentError("Appointment not found", 404);
  const a = data as unknown as Appointment & { google_calendar_id?: string };

  if (cfg.mode !== "google" || !cfg.serviceAccount || !cfg.calendarId) {
    await db.from("appointments").update({ sync_state: "local_only", sync_error: null }).eq("id", id);
    return { ...a, sync_state: "local_only" };
  }
  try {
    const { data: row } = await db.from("appointments").select("google_calendar_id, google_event_id").eq("id", id).single();
    const ev = toGoogleEvent(a, cfg.timezone, cfg.temp);
    const sameCal = row?.google_calendar_id === cfg.calendarId;
    const saved =
      row?.google_event_id && sameCal
        ? await patchEvent(cfg.serviceAccount, cfg.calendarId, row.google_event_id, ev)
        : await insertEvent(cfg.serviceAccount, cfg.calendarId, ev);
    const patch = {
      google_calendar_id: cfg.calendarId,
      google_event_id: saved.id,
      google_etag: saved.etag,
      google_updated_at: saved.updated,
      google_html_link: saved.htmlLink ?? null,
      sync_state: "synced" as const,
      sync_error: null,
      synced_at: new Date().toISOString(),
    };
    await db.from("appointments").update(patch).eq("id", id);
    return { ...a, ...patch };
  } catch (e) {
    const msg = (e as Error).message.slice(0, 500);
    await db.from("appointments").update({ sync_state: "error", sync_error: msg }).eq("id", id);
    return { ...a, sync_state: "error", sync_error: msg };
  }
}

export interface AppointmentInput {
  title?: string | null;
  service_name?: string | null;
  service_id?: string | null;
  customer_id?: string | null;
  project_id?: string | null;
  starts_at: string;
  ends_at: string;
  all_day?: boolean;
  address?: string | null;
  notes?: string | null;
  status?: AppointmentStatus;
}

export async function createAppointment(input: AppointmentInput, source: "admin" | "intake" | "booking" = "admin") {
  const db = createAdminClient();
  if (new Date(input.ends_at) < new Date(input.starts_at)) throw new AppointmentError("End time is before the start time");
  let title = input.title?.trim();
  if (!title) {
    let who: string | null = null;
    if (input.customer_id) {
      const { data } = await db.from("customers").select("full_name").eq("id", input.customer_id).single();
      who = data?.full_name ?? null;
    }
    title = [input.service_name, who].filter(Boolean).join(" – ") || "Appointment";
  }
  const { data, error } = await db
    .from("appointments")
    .insert({
      title,
      service_name: input.service_name ?? null,
      service_id: input.service_id ?? null,
      customer_id: input.customer_id ?? null,
      project_id: input.project_id ?? null,
      starts_at: input.starts_at,
      ends_at: input.ends_at,
      all_day: input.all_day ?? false,
      address: input.address ?? null,
      notes: input.notes ?? null,
      status: input.status ?? "scheduled",
      source,
      sync_state: "pending",
    })
    .select("id")
    .single();
  if (error || !data) throw error ?? new Error("Could not save the appointment");
  if (input.project_id) {
    await db.from("projects").update({ appointment_id: data.id }).eq("id", input.project_id).is("appointment_id", null);
  }
  return pushAppointment(data.id);
}

export async function updateAppointment(id: string, patch: Partial<AppointmentInput>) {
  const db = createAdminClient();
  const clean: Record<string, unknown> = {};
  for (const k of ["title", "service_name", "starts_at", "ends_at", "all_day", "address", "notes", "customer_id", "project_id"] as const) {
    if (k in patch) clean[k] = patch[k as keyof AppointmentInput] ?? null;
  }
  if (clean.title === null) delete clean.title;
  if (clean.starts_at && clean.ends_at && new Date(String(clean.ends_at)) < new Date(String(clean.starts_at))) {
    throw new AppointmentError("End time is before the start time");
  }
  const { error } = await db.from("appointments").update({ ...clean, sync_state: "pending" }).eq("id", id);
  if (error) throw error;
  return pushAppointment(id);
}

/** confirm (request -> scheduled), complete, cancel, reopen. Never deletes. */
export async function setAppointmentStatus(id: string, action: "confirm" | "complete" | "cancel" | "reopen") {
  const db = createAdminClient();
  const status: AppointmentStatus =
    action === "complete" ? "completed" : action === "cancel" ? "cancelled" : "scheduled";
  const { data, error } = await db
    .from("appointments")
    .update({
      status,
      sync_state: "pending",
      completed_at: action === "complete" ? new Date().toISOString() : null,
    })
    .eq("id", id)
    .select("project_id")
    .single();
  if (error || !data) throw new AppointmentError("Appointment not found", 404);
  // Handoff 3: "mark complete" moves the project to Shot and into the upload queue
  if (action === "complete" && data.project_id) {
    await db
      .from("projects")
      .update({ status: "shot", ready_for_upload: true })
      .eq("id", data.project_id)
      .eq("status", "booked");
  }
  return pushAppointment(id);
}

/**
 * Inquiry/booking form hook: a request with a preferred date becomes a
 * REQUEST appointment (all-day, tentative) on the calendar. Never throws:
 * the client's form submission must not fail because of the calendar.
 */
export async function createRequestFromIntake(opts: {
  customer_id: string;
  project_id: string;
  service_id: string | null;
  service_name: string;
  people: string;
  event_date: string | null | undefined;
  address: string | null;
  estimated_minutes?: number | null;
}) {
  if (!opts.event_date) return null;
  try {
    const tz = getCalendarConfig().timezone;
    const { zonedToUtc } = await import("@/lib/mileage/ics");
    const [y, m, d] = opts.event_date.split("-").map(Number);
    const start = zonedToUtc(y, m, d, 0, 0, 0, tz);
    const end = zonedToUtc(y, m, d, 23, 59, 0, tz);
    return await createAppointment(
      {
        title: `${opts.service_name} – ${opts.people}`,
        service_name: opts.service_name,
        service_id: opts.service_id,
        customer_id: opts.customer_id,
        project_id: opts.project_id,
        starts_at: start.toISOString(),
        ends_at: end.toISOString(),
        all_day: true,
        address: opts.address,
        notes: opts.estimated_minutes ? `Estimated job time: ${opts.estimated_minutes} min. Time not set yet.` : "Time not set yet.",
        status: "requested",
      },
      "intake",
    );
  } catch (e) {
    console.error("calendar request from intake failed", e);
    return null;
  }
}
