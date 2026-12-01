import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import { matchOrCreateCustomer } from "@/lib/customers";
import { estimateMany, type AddonRule, type Estimate, type ServiceRule } from "@/lib/job-time";
import { createAdminClient } from "@/lib/supabase/admin";
import { createRequestFromIntake } from "@/lib/calendar/appointments";

/**
 * Client intake form (public, no login).
 * Submitting: match or create the client by email, create a project with
 * the property details and the job-time estimate, and keep the raw answers
 * in intake_submissions for the admin to review.
 */

const SERVICE_COLS =
  "id, name, description, category, base_price_cents, base_minutes, uses_property_details, sqft_included, minutes_per_extra_1000_sqft, minutes_per_bedroom, minutes_per_bathroom";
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
  venue: text(300),
  guest_count: text(40),
  heard_about: text(120),
  plans: z.string().trim().min(1, "Tell us a little about your plans").max(4000),
  // Real estate only
  property_address: text(500),
  property_type: text(40),
  sqft: num(100_000),
  bedrooms: num(50),
  bathrooms: num(50),
  occupancy: text(20),
  addon_ids: z.array(z.string().uuid()).max(20).default([]),
  // Spam trap: real people never see or fill this
  website: z.string().max(0).optional(),
});
export type IntakeInput = z.infer<typeof intakeSchema>;

export class IntakeError extends Error {
  constructor(
    message: string,
    public status = 400,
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
    if (!input.property_address) throw new IntakeError("Enter the property address.");
    if (!(input.sqft && input.sqft > 0)) throw new IntakeError("Enter the property's approximate square footage.");
  }
  const chosenAddons = addons.filter((a) => input.addon_ids.includes(a.id));
  const estimate = estimateMany(
    chosenServices,
    needsProperty ? { sqft: input.sqft, bedrooms: input.bedrooms, bathrooms: input.bathrooms } : {},
    chosenAddons,
  );
  const serviceNames = chosenServices.map((s) => s.name);

  const details = {
    services: serviceNames,
    partner_name: input.partner_name,
    event_date: input.event_date,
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

  const address = (needsProperty ? input.property_address : input.venue) ?? null;
  const people = input.partner_name ? `${input.name} & ${input.partner_name}` : input.name;

  // Client + project (status Booked) via the shared customer API
  const { customer_id, project_id } = await matchOrCreateCustomer({
    name: input.name,
    email: input.email,
    phone: input.phone,
    address: needsProperty ? input.property_address : null,
    service_id: chosenServices[0].id,
    service_name: serviceNames.join(" + "),
    notes: input.heard_about ? `Heard about us: ${input.heard_about}` : null,
  });

  const dateLabel = input.event_date
    ? new Date(`${input.event_date}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
    : null;
  const title = [serviceNames.join(" + "), needsProperty ? input.property_address : people, dateLabel]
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
  await db.from("intake_submissions").insert({
    service_id: chosenServices[0].id,
    customer_id,
    project_id,
    answers: { ...answers, services: serviceNames, address },
    estimated_minutes: estimate.minutes,
    ip_hash: ipHash,
  });

  // Calendar sync (Peter, P5): a preferred date becomes a "REQUEST" all-day
  // event on the connected Google Calendar (TEMP: New England Home Finders'
  // calendar). Never throws, so the form can't fail because of the calendar.
  await createRequestFromIntake({
    customer_id,
    project_id,
    service_id: chosenServices[0].id,
    service_name: serviceNames.join(" + "),
    people,
    event_date: input.event_date,
    address,
    estimated_minutes: estimate.minutes,
  });

  return { estimate, serviceName: serviceNames.join(" + "), firstName: input.name.split(/\s+/)[0] };
}
