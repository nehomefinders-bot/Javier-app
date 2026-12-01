import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import { matchOrCreateCustomer } from "@/lib/customers";
import { estimateJob, type AddonRule, type Estimate, type ServiceRule } from "@/lib/job-time";
import { createAdminClient } from "@/lib/supabase/admin";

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

export const intakeSchema = z.object({
  service_id: z.string().uuid("Choose a service"),
  property_type: text(40),
  sqft: num(100_000),
  bedrooms: num(50),
  bathrooms: num(50),
  occupancy: text(20),
  addon_ids: z.array(z.string().uuid()).max(20).default([]),
  preferred_dates: text(300),
  access_notes: text(1000),
  heard_about: text(120),
  notes: text(2000),
  name: z.string().trim().min(1, "Your name is required").max(200),
  email: z.string().trim().email("Enter a valid email").max(320),
  phone: z.string().trim().min(7, "Enter a phone number").max(40),
  address: z.string().trim().min(5, "Enter the property or shoot address").max(500),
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
  const service = services.find((s) => s.id === input.service_id);
  if (!service) throw new IntakeError("That service isn't available. Please choose another.");
  const chosen = addons.filter((a) => input.addon_ids.includes(a.id));
  const estimate = estimateJob(
    service,
    { sqft: input.sqft, bedrooms: input.bedrooms, bathrooms: input.bathrooms },
    chosen,
  );

  const details = {
    service: service.name,
    property_type: service.uses_property_details ? input.property_type : null,
    sqft: service.uses_property_details ? input.sqft : null,
    bedrooms: service.uses_property_details ? input.bedrooms : null,
    bathrooms: service.uses_property_details ? input.bathrooms : null,
    occupancy: service.uses_property_details ? input.occupancy : null,
    addons: chosen.map((a) => a.name),
    preferred_dates: input.preferred_dates,
    access_notes: input.access_notes,
    heard_about: input.heard_about,
    notes: input.notes,
    estimate_lines: estimate.lines,
  };

  // Client + project (status Booked) via the shared customer API
  const { customer_id, project_id } = await matchOrCreateCustomer({
    name: input.name,
    email: input.email,
    phone: input.phone,
    address: input.address,
    service_id: service.id,
    service_name: service.name,
    notes: input.heard_about ? `Heard about us: ${input.heard_about}` : null,
  });

  await db
    .from("projects")
    .update({ estimated_minutes: estimate.minutes, property_details: details, source: "intake" })
    .eq("id", project_id);

  const { website: _honeypot, ...answers } = input;
  void _honeypot;
  await db.from("intake_submissions").insert({
    service_id: service.id,
    customer_id,
    project_id,
    answers,
    estimated_minutes: estimate.minutes,
    ip_hash: ipHash,
  });

  return { estimate, serviceName: service.name, firstName: input.name.split(/\s+/)[0] };
}
