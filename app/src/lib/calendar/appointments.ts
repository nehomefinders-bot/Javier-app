import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { localDate } from "@/lib/mileage/plan";
import { getCalendarConfig } from "./config";
import { insertEvent, patchEvent, type GEvent } from "./google";
import type { Appointment, AppointmentStatus } from "./types";
import { checkTravelRadius, type TravelWarning } from "@/lib/scheduling/travel";

export const APPOINTMENT_COLUMNS =
  "id, title, service_name, service_id, customer_id, project_id, starts_at, ends_at, all_day, address, notes, status, source, google_event_id, google_html_link, sync_state, sync_error, synced_at, completed_at, ready_for_upload, slot_override, override_note, email_status, is_demo, created_at, updated_at, customer:customers(full_name, email, phone, is_demo)";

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
export async function getUpcomingAppointments({
  from,
  to,
  customerId,
  readyForUpload,
  limit = 100,
}: {
  from: Date;
  to: Date;
  customerId?: string;
  readyForUpload?: boolean;
  limit?: number;
}) {
  const db = createAdminClient();
  let q = db
    .from("appointments")
    .select("id, title, project_id, customer_id, service_name, starts_at, ends_at, all_day, address, status, ready_for_upload")
    .gte("starts_at", from.toISOString())
    .lte("starts_at", to.toISOString())
    .neq("status", "cancelled")
    .eq("is_demo", false)
    .order("starts_at")
    .limit(Math.min(Math.max(limit, 1), 200));
  if (customerId) q = q.eq("customer_id", customerId);
  if (readyForUpload === true) q = q.eq("ready_for_upload", true);
  if (readyForUpload === false) q = q.eq("ready_for_upload", false);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []).map((row) => ({
    id: row.id,
    type: row.service_name,
    service_name: row.service_name,
    title: row.title,
    starts_at: row.starts_at,
    ends_at: row.ends_at,
    all_day: row.all_day,
    status: row.status,
    customer_id: row.customer_id,
    project_id: row.project_id,
    address: row.address,
    ready_for_upload: Boolean(row.ready_for_upload),
  }));
}

/** Aileen calls this when a gallery is created, so the job leaves the upload queue. */
export async function clearReadyForUpload(opts: { appointmentId?: string; projectId?: string }) {
  if (!opts.appointmentId && !opts.projectId) {
    throw new AppointmentError("Pass appointment_id or project_id");
  }
  const db = createAdminClient();
  if (opts.appointmentId) {
    const { data, error } = await db
      .from("appointments")
      .update({ ready_for_upload: false })
      .eq("id", opts.appointmentId)
      .select("id, project_id")
      .maybeSingle();
    if (error) throw error;
    if (!data) throw new AppointmentError("Appointment not found", 404);
    if (data.project_id) await db.from("projects").update({ ready_for_upload: false }).eq("id", data.project_id);
    return { appointment_id: data.id, project_id: data.project_id, ready_for_upload: false };
  }
  const { data, error } = await db
    .from("appointments")
    .update({ ready_for_upload: false })
    .eq("project_id", opts.projectId!)
    .eq("ready_for_upload", true)
    .select("id");
  if (error) throw error;
  await db.from("projects").update({ ready_for_upload: false }).eq("id", opts.projectId!);
  return { project_id: opts.projectId, appointments_cleared: (data ?? []).length, ready_for_upload: false };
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
  if (error || !data) {
    throwIfOverlap(error);
    throw new AppointmentError("Appointment not found", 404);
  }
  const a = data as unknown as Appointment & { google_calendar_id?: string };

  if (a.is_demo) {
    await db.from("appointments").update({ sync_state: "local_only", sync_error: null }).eq("id", id);
    return { ...a, sync_state: "local_only" };
  }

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
  /** Book or move a time that recommended slots would hide (admin only). */
  slot_override?: boolean;
  override_note?: string | null;
}


async function assertSlotOrOverride(input: { starts_at: string; ends_at: string; all_day?: boolean; slot_override?: boolean; address?: string | null }, exceptId?: string) {
  if (input.all_day) return;
  const { explainSlot } = await import("./slots");
  const check = await explainSlot({
    startsAt: new Date(input.starts_at),
    endsAt: new Date(input.ends_at),
    exceptId,
    address: input.address,
  });
  if (check.allowed) return;
  if (input.slot_override) return;
  const why = check.reasons
    .map((r) =>
      r === "blocked"
        ? "it falls in blocked-off time"
        : r === "conflict"
          ? "it overlaps another appointment"
          : r === "travel"
            ? "there is not enough travel time from the previous job or before the next one"
            : "it is outside business hours or on a day off",
    )
    .join(", and ");
  const err = new AppointmentError(`That time is not a recommended slot because ${why}. Book it anyway as an override, or pick a recommended time.`, 409);
  (err as AppointmentError & { reasons: string[] }).reasons = check.reasons;
  throw err;
}

function throwIfOverlap(error: { code?: string; message?: string; hint?: string } | null | undefined): void {
  if (!error) return;
  const text = `${error.code ?? ""} ${error.message ?? ""} ${error.hint ?? ""}`;
  if (text.includes("APPOINTMENT_OVERLAP") || error.code === "23P01") {
    throw new AppointmentError(
      "That time overlaps another appointment. Two bookings cannot take the same slot. Pick a different time, or an admin can explicitly override to double-book.",
      409,
    );
  }
}

export async function createAppointment(input: AppointmentInput, source: "admin" | "intake" | "booking" = "admin") {
  const db = createAdminClient();
  if (new Date(input.ends_at) < new Date(input.starts_at)) throw new AppointmentError("End time is before the start time");
  await assertSlotOrOverride(input);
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
      slot_override: Boolean(input.slot_override),
      override_note: input.slot_override ? (input.override_note ?? "Admin overrode a recommended slot") : null,
      source,
      sync_state: "pending",
    })
    .select("id")
    .single();
  if (error || !data) {
    throwIfOverlap(error);
    throw error ?? new Error("Could not save the appointment");
  }
  if (input.project_id) {
    await db.from("projects").update({ appointment_id: data.id }).eq("id", input.project_id).is("appointment_id", null);
  }
  return withTravelWarning(await pushAppointment(data.id));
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
  if (clean.starts_at || clean.ends_at) {
    const { data: current } = await db.from("appointments").select("starts_at, ends_at, all_day, address").eq("id", id).single();
    if (!current) throw new AppointmentError("Appointment not found", 404);
    await assertSlotOrOverride(
      {
        starts_at: String(clean.starts_at ?? current.starts_at),
        ends_at: String(clean.ends_at ?? current.ends_at),
        all_day: ("all_day" in clean ? Boolean(clean.all_day) : current.all_day),
        slot_override: patch.slot_override,
        address: ("address" in patch ? patch.address : undefined) ?? (current as { address?: string | null }).address,
      },
      id,
    );
    if (patch.slot_override) {
      clean.slot_override = true;
      clean.override_note = patch.override_note ?? "Admin overrode a recommended slot when rescheduling";
    }
  }
  const { error } = await db.from("appointments").update({ ...clean, sync_state: "pending" }).eq("id", id);
  if (error) {
    throwIfOverlap(error);
    throw error;
  }
  return withTravelWarning(await pushAppointment(id));
}

async function withTravelWarning<T extends { address?: string | null }>(row: T): Promise<T & { travel_warning: TravelWarning | null }> {
  return { ...row, travel_warning: await checkTravelRadius(row.address) };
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
      ready_for_upload: action === "complete",
    })
    .eq("id", id)
    .select("project_id")
    .single();
  if (error || !data) {
    throwIfOverlap(error);
    throw new AppointmentError("Appointment not found", 404);
  }
  // Handoff 3: "mark complete" moves the project to Shot and into the upload queue
  if (action === "complete" && data.project_id) {
    await db.from("projects").update({ ready_for_upload: true }).eq("id", data.project_id);
    await db
      .from("projects")
      .update({ status: "shot" })
      .eq("id", data.project_id)
      .eq("status", "booked");
  }
  return withTravelWarning(await pushAppointment(id));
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
