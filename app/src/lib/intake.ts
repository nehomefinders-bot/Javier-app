import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import { matchOrCreateCustomer } from "@/lib/customers";
import { estimateMany, type AddonRule, type Estimate, type ServiceRule } from "@/lib/job-time";
import { createAdminClient } from "@/lib/supabase/admin";
import { AppointmentError, createAppointment, createRequestFromIntake } from "@/lib/calendar/appointments";
import { explainSlot } from "@/lib/calendar/slots";
import { getSchedulingSettings } from "@/lib/scheduling/settings";
import { publicSiteUrl, sendBookingEmails } from "@/lib/email/send";
import { formatEastern } from "@/lib/email/templates";
import {
  SLOT_TAKEN_MESSAGE,
  isoPair,
  isOverlapError,
  slotRevalidation,
  slotRevalidationMessage,
} from "@/lib/booking/validate";
import { bookingWindow, bookingWindowMessage, dateInBookingWindow } from "@/lib/booking/window";

/**
 * Public inquiry / booking form (no login).
 * Submitting: match or create the client by email, create a project with
 * status Booked, keep the raw answers in intake_submissions, and — when a
 * time slot is chosen — create a real appointment (requested unless
 * auto-confirm is on). Emails are attempted after a successful save and
 * never fail the booking.
 */

const SERVICE_COLS =
  "id, name, description, category, base_price_cents, base_minutes, prep_buffer_minutes, uses_property_details, sqft_included, minutes_per_extra_1000_sqft, minutes_per_bedroom, minutes_per_bathroom";
const ADDON_COLS = "id, name, description, minutes, price_cents, category";

export async function getCatalog(): Promise<{ services: ServiceRule[]; addons: AddonRule[] }> {
  const db = createAdminClient();
  const [{ data: services }, { data: addons }] = await Promise.all([
    db.from("services").select(SERVICE_COLS).eq("active", true).order("sort_order").order("name"),
    db.from("service_addons").select(ADDON_COLS).eq("active", true).order("sort_order").order("name"),
  ]);
  return { services: (services ?? []) as ServiceRule[], addons: (addons ?? []) as AddonRule[] };
}

const num = (max: number) =>
  z.preprocess(
    (v) => (v === "" || v === null || v === undefined ? null : Number(v)),
    z.number().min(0).max(max).nullable(),
  );
const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : null));
const iso = z
  .string()
  .trim()
  .optional()
  .or(z.literal(""))
  .transform((v) => (v ? v : null));

export const GUEST_COUNTS = ["Just us two", "Under 50", "50 to 100", "100 to 150", "150 to 200", "200+"] as const;
export const HEARD_ABOUT = ["Instagram", "Facebook", "Google", "A friend or family member", "Wedding venue / vendor", "Real estate agent", "Past client", "Other"] as const;

export const intakeSchema = z.object({
  service_ids: z.array(z.string().uuid()).min(1, "Choose what you're planning").max(10),
  name: z.string().trim().min(1, "Your name is required").max(200),
  partner_name: text(200),
  email: z.string().trim().email("Enter a valid email").max(320),
  phone: text(40),
  event_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .or(z.literal(""))
    .transform((v) => (v ? v : null)),
  starts_at: iso,
  ends_at: iso,
  venue: text(300),
  guest_count: text(40),
  heard_about: text(120),
  plans: z.string().trim().min(1, "Tell us a little about your plans").max(4000),
  property_address: text(500),
  property_type: text(40),
  sqft: num(100_000),
  bedrooms: num(50),
  bathrooms: num(50),
  occupancy: text(20),
  addon_ids: z.array(z.string().uuid()).max(20).default([]),
  website: z.string().max(0).optional(),
});
export type IntakeInput = z.infer<typeof intakeSchema>;

export class IntakeError extends Error {
  constructor(
    message: string,
    public status = 400,
    public code?: string,
  ) {
    super(message);
  }
}

const MAX_PER_HOUR = 5;

export function hashIp(ip: string | null): string | null {
  if (!ip) return null;
  const salt = process.env.INTERNAL_API_SECRET ?? "intake";
  return createHash("sha256").update(`${salt}:${ip}`).digest("hex").slice(0, 32);
}

export interface IntakeResult {
  estimate: Estimate;
  serviceName: string;
  firstName: string;
  whenLabel: string | null;
  autoConfirmed: boolean;
  emailSent: boolean;
  bookingKind: "slot" | "request" | "inquiry";
}

export async function submitIntake(input: IntakeInput, ipHash: string | null): Promise<IntakeResult> {
  const db = createAdminClient();

  if (ipHash) {
    const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const { count } = await db
      .from("intake_submissions")
      .select("id", { count: "exact", head: true })
      .eq("ip_hash", ipHash)
      .gte("created_at", since);
    if ((count ?? 0) >= MAX_PER_HOUR) {
      throw new IntakeError("We've received several requests from you already. Please try again later or contact us directly.", 429);
    }
  }

  const { services, addons } = await getCatalog();
  const chosenServices = services.filter((s) => input.service_ids.includes(s.id));
  if (!chosenServices.length) throw new IntakeError("Please choose what you're planning.");
  const needsProperty = chosenServices.some((s) => s.uses_property_details);
  if (needsProperty) {
    if (!input.property_address) throw new IntakeError("Enter the address / location of the shoot.");
    if (!(input.sqft && input.sqft > 0)) throw new IntakeError("Enter the property's approximate square footage.");
  }
  const chosenAddons = addons.filter((a) => input.addon_ids.includes(a.id));
  const estimate = estimateMany(
    chosenServices,
    needsProperty ? { sqft: input.sqft, bedrooms: input.bedrooms, bathrooms: input.bathrooms } : {},
    chosenAddons,
  );
  const serviceNames = chosenServices.map((s) => s.name);
  const settings = await getSchedulingSettings();
  const autoConfirm = Boolean(settings.auto_confirm_online_bookings);
  if (input.event_date) {
    const win = bookingWindow(settings.online_booking_window_days, new Date(), settings.timezone);
    if (!dateInBookingWindow(input.event_date, settings.online_booking_window_days, new Date(), settings.timezone)) {
      throw new IntakeError(bookingWindowMessage(win.days, win.max), 422, "date_window");
    }
  }


  const details = {
    services: serviceNames,
    partner_name: input.partner_name,
    event_date: input.event_date,
    starts_at: input.starts_at,
    ends_at: input.ends_at,
    venue: input.venue,
    guest_count: input.guest_count,
    property_type: needsProperty ? input.property_type : null,
    sqft: needsProperty ? input.sqft : null,
    bedrooms: needsProperty ? input.bedrooms : null,
    bathrooms: needsProperty ? input.bathrooms : null,
    occupancy: needsProperty ? input.occupancy : null,
    addons: chosenAddons.map((a) => a.name),
    preferred_dates: input.event_date,
    heard_about: input.heard_about,
    notes: input.plans,
    estimate_lines: estimate.lines,
  };

  const address = (input.property_address || input.venue) ?? null;
  const people = input.partner_name ? `${input.name} & ${input.partner_name}` : input.name;

  const slotTimes = input.starts_at && input.ends_at ? isoPair(input.starts_at, input.ends_at) : null;
  if (input.starts_at || input.ends_at) {
    if (!slotTimes) throw new IntakeError("Please choose a valid start and end time.", 422);
    const check = await explainSlot({
      startsAt: slotTimes.starts,
      endsAt: slotTimes.ends,
      address,
    });
    const verdict = slotRevalidation(check);
    if (verdict !== "ok") {
      throw new IntakeError(slotRevalidationMessage(verdict) ?? SLOT_TAKEN_MESSAGE, 409, verdict === "taken" ? "slot_taken" : "slot_unavailable");
    }
  }

  const { customer_id, project_id } = await matchOrCreateCustomer({
    name: input.name,
    email: input.email,
    phone: input.phone,
    address,
    service_id: chosenServices[0].id,
    service_name: serviceNames.join(" + "),
    notes: input.heard_about ? `Heard about us: ${input.heard_about}` : null,
  });

  const dateLabel = input.event_date
    ? new Date(`${input.event_date}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
    : null;
  const title = [serviceNames.join(" + "), address || people, dateLabel]
    .filter(Boolean)
    .join(" · ")
    .slice(0, 200);

  await db
    .from("projects")
    .update({
      title,
      property_address: address,
      estimated_minutes: estimate.minutes,
      property_details: details,
      source: "intake",
    })
    .eq("id", project_id);

  const { website: _honeypot, ...answers } = input;
  void _honeypot;
  const { data: submission, error: subError } = await db
    .from("intake_submissions")
    .insert({
      service_id: chosenServices[0].id,
      customer_id,
      project_id,
      answers: { ...answers, services: serviceNames, address },
      estimated_minutes: estimate.minutes,
      ip_hash: ipHash,
    })
    .select("id")
    .single();
  if (subError) console.warn("intake_submissions insert", subError.message);
  const submissionId = submission?.id ?? null;

  let appointmentId: string | null = null;
  let bookingKind: IntakeResult["bookingKind"] = "inquiry";
  let whenLabel: string | null = dateLabel;

  if (slotTimes) {
    bookingKind = "slot";
    whenLabel = formatEastern(slotTimes.starts.toISOString());
    try {
      const appt = await createAppointment(
        {
          title,
          service_name: serviceNames.join(" + "),
          service_id: chosenServices[0].id,
          customer_id,
          project_id,
          starts_at: slotTimes.starts.toISOString(),
          ends_at: slotTimes.ends.toISOString(),
          all_day: false,
          address,
          notes: input.plans,
          status: autoConfirm ? "scheduled" : "requested",
        },
        "booking",
      );
      appointmentId = appt.id;
      if (submissionId) {
        await db.from("appointments").update({ intake_submission_id: submissionId }).eq("id", appointmentId);
      }
    } catch (e) {
      if (isOverlapError(e) || (e instanceof AppointmentError && e.status === 409)) {
        throw new IntakeError(SLOT_TAKEN_MESSAGE, 409, "slot_taken");
      }
      throw e;
    }
  } else if (input.event_date) {
    bookingKind = "request";
    whenLabel = formatEastern(`${input.event_date}T12:00:00-05:00`, true);
    const req = await createRequestFromIntake({
      customer_id,
      project_id,
      service_id: chosenServices[0].id,
      service_name: serviceNames.join(" + "),
      people,
      event_date: input.event_date,
      address,
      estimated_minutes: estimate.minutes,
    });
    appointmentId = req && typeof req === "object" && "id" in req ? String((req as { id: string }).id) : null;
  }

  let emailSent = false;
  try {
    const mail = await sendBookingEmails({
      customerName: input.name,
      customerEmail: input.email,
      customerPhone: input.phone,
      serviceName: serviceNames.join(" + "),
      whenLabel: whenLabel ?? "Date and time to be confirmed",
      address,
      notes: input.plans,
      autoConfirmed: bookingKind === "slot" && autoConfirm,
      adminUrl: `${publicSiteUrl()}/admin/appointments`,
      replyTo: settings.notification_email,
      adminEmailTo: settings.notification_email,
      appointmentId,
      submissionId,
    });
    emailSent = mail.customerEmailed;
    if (appointmentId) await db.from("appointments").update({ email_status: mail.status }).eq("id", appointmentId);
    if (submissionId) await db.from("intake_submissions").update({ email_status: mail.status }).eq("id", submissionId);
  } catch (e) {
    console.error("booking email wrapper failed", e);
    if (appointmentId) await db.from("appointments").update({ email_status: "failed" }).eq("id", appointmentId).then(() => null, () => null);
    if (submissionId) await db.from("intake_submissions").update({ email_status: "failed" }).eq("id", submissionId).then(() => null, () => null);
  }

  return {
    estimate,
    serviceName: serviceNames.join(" + "),
    firstName: input.name.split(/\s+/)[0],
    whenLabel,
    autoConfirmed: bookingKind === "slot" && autoConfirm,
    emailSent,
    bookingKind,
  };
}
