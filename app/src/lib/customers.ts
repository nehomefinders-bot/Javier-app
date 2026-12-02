import "server-only";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * HANDOFF 1 (Booking -> Customer), owned by Aileen, called by Peter.
 *
 * Input:  name, email, phone, address, service (id), optional appointment id
 * Output: customer ID and project ID (+ whether the customer already existed)
 *
 * Matching rule: same email (case-insensitive) = same customer. If no
 * email match, a phone match is used. Otherwise a new customer is made.
 * A new project with status "booked" is always created.
 */
export const matchOrCreateInput = z.object({
  name: z.string().trim().min(1).max(200),
  email: z.preprocess(
    (v) => (v == null || String(v).trim() === "" ? null : String(v).trim().toLowerCase()),
    z.string().email().max(320).nullable(),
  ),
  phone: z.string().trim().max(40).optional().nullable(),
  address: z.string().trim().max(500).optional().nullable(),
  service_id: z.string().uuid().optional().nullable(),
  service_name: z.string().trim().max(200).optional().nullable(),
  appointment_id: z.string().uuid().optional().nullable(),
  notes: z.string().trim().max(5000).optional().nullable(),
});
export type MatchOrCreateInput = z.infer<typeof matchOrCreateInput>;

export interface MatchOrCreateResult {
  customer_id: string;
  project_id: string;
  matched: boolean;
}

const normPhone = (p?: string | null) => (p ? p.replace(/[^\d+]/g, "") : null);

export async function matchOrCreateCustomer(
  input: MatchOrCreateInput,
): Promise<MatchOrCreateResult> {
  const db = createAdminClient();
  const email = input.email ? input.email.toLowerCase() : null;
  const phone = normPhone(input.phone);

  // 1. Match by email (only when one is given), then by phone
  let customerId: string | null = null;
  if (email) {
    const { data } = await db.from("customers").select("id").eq("email", email).maybeSingle();
    if (data) customerId = data.id;
  }
  if (!customerId && phone) {
    const { data } = await db.from("customers").select("id").eq("phone", phone).limit(1);
    if (data?.length) customerId = data[0].id;
  }
  const matched = customerId !== null;

  // 2. Create if new (handle a race with the unique email index)
  if (!customerId) {
    const { data, error } = await db
      .from("customers")
      .insert({ full_name: input.name, email, phone, notes: input.notes ?? null })
      .select("id")
      .single();
    if (error) {
      if (error.code === "23505" && email) {
        const { data: again } = await db.from("customers").select("id").eq("email", email).maybeSingle();
        if (!again) throw error;
        customerId = again.id;
      } else {
        throw error;
      }
    } else {
      customerId = data.id;
    }
  } else if (phone) {
    // Fill a missing phone on an existing customer, never overwrite
    await db.from("customers").update({ phone }).eq("id", customerId).is("phone", null);
  }

  // 3. Remember the address on the customer profile
  if (input.address) {
    await db
      .from("customer_addresses")
      .upsert(
        { customer_id: customerId, address: input.address },
        { onConflict: "customer_id,address", ignoreDuplicates: true },
      );
  }

  // 4. New project, status Booked
  const title = [input.service_name, input.address].filter(Boolean).join(" at ") || "New booking";
  const { data: project, error: projectError } = await db
    .from("projects")
    .insert({
      customer_id: customerId,
      title,
      property_address: input.address ?? null,
      status: "booked",
      service_id: input.service_id ?? null,
      appointment_id: input.appointment_id ?? null,
    })
    .select("id")
    .single();
  if (projectError) throw projectError;

  return { customer_id: customerId!, project_id: project.id, matched };
}
