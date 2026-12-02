"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { deleteCustomerFiles } from "@/lib/galleries";
import { createClient } from "@/lib/supabase/server";

const customerSchema = z.object({
  full_name: z.string().trim().min(1, "Name is required").max(200),
  email: z.preprocess(
    (v) => (v == null || String(v).trim() === "" ? null : String(v).trim().toLowerCase()),
    z.string().email("Enter a valid email").nullable(),
  ),
  phone: z.string().trim().max(40).optional().transform((v) => v || null),
  notes: z.string().trim().max(5000).optional().transform((v) => v || null),
});

function readCustomer(formData: FormData) {
  return customerSchema.safeParse({
    full_name: formData.get("full_name"),
    email: formData.get("email"),
    phone: formData.get("phone") ?? undefined,
    notes: formData.get("notes") ?? undefined,
  });
}

const firstError = (e: z.ZodError) => e.issues[0]?.message ?? "Invalid input";

export async function createCustomer(formData: FormData) {
  await requireAdmin();
  const parsed = readCustomer(formData);
  if (!parsed.success) redirect(`/admin/customers/new?error=${encodeURIComponent(firstError(parsed.error))}`);

  const supabase = await createClient();
  const { data, error } = await supabase.from("customers").insert(parsed.data).select("id").single();
  if (error) {
    const msg = error.code === "23505" ? "A customer with that email already exists" : "Could not save";
    redirect(`/admin/customers/new?error=${encodeURIComponent(msg)}`);
  }
  revalidatePath("/admin/customers");
  redirect(`/admin/customers/${data.id}`);
}

export async function updateCustomer(id: string, formData: FormData) {
  await requireAdmin();
  const parsed = readCustomer(formData);
  if (!parsed.success) redirect(`/admin/customers/${id}?error=${encodeURIComponent(firstError(parsed.error))}`);

  const supabase = await createClient();
  const { error } = await supabase.from("customers").update(parsed.data).eq("id", id);
  if (error) {
    const msg = error.code === "23505" ? "Another customer already uses that email" : "Could not save";
    redirect(`/admin/customers/${id}?error=${encodeURIComponent(msg)}`);
  }
  revalidatePath(`/admin/customers/${id}`);
  redirect(`/admin/customers/${id}?saved=1`);
}

export async function addAddress(customerId: string, formData: FormData) {
  await requireAdmin();
  const address = String(formData.get("address") ?? "").trim();
  if (!address) return;
  const supabase = await createClient();
  await supabase
    .from("customer_addresses")
    .upsert({ customer_id: customerId, address }, { onConflict: "customer_id,address", ignoreDuplicates: true });
  revalidatePath(`/admin/customers/${customerId}`);
}

export async function createProject(customerId: string, formData: FormData) {
  await requireAdmin();
  const title = String(formData.get("title") ?? "").trim();
  const property_address = String(formData.get("property_address") ?? "").trim() || null;
  if (!title) redirect(`/admin/customers/${customerId}?error=${encodeURIComponent("Project title is required")}`);

  const supabase = await createClient();
  await supabase.from("projects").insert({ customer_id: customerId, title, property_address, status: "booked" });
  revalidatePath(`/admin/customers/${customerId}`);
}

export async function updateAddress(customerId: string, addressId: string, formData: FormData) {
  await requireAdmin();
  const page = `/admin/customers/${customerId}`;
  const address = String(formData.get("address") ?? "").trim().slice(0, 500);
  if (!address) redirect(`${page}?error=${encodeURIComponent("Address can't be empty")}`);
  const supabase = await createClient();
  const { error } = await supabase
    .from("customer_addresses")
    .update({ address })
    .eq("id", addressId)
    .eq("customer_id", customerId);
  if (error) {
    const msg = error.code === "23505" ? "That address is already on this client" : "Could not save";
    redirect(`${page}?error=${encodeURIComponent(msg)}`);
  }
  revalidatePath(page);
  redirect(`${page}?saved=1`);
}

export async function deleteAddress(customerId: string, addressId: string) {
  await requireAdmin();
  const supabase = await createClient();
  await supabase.from("customer_addresses").delete().eq("id", addressId).eq("customer_id", customerId);
  revalidatePath(`/admin/customers/${customerId}`);
}

export async function deleteCustomer(id: string) {
  await requireAdmin();
  await deleteCustomerFiles(id); // photo files in storage; rows cascade below
  const supabase = await createClient();
  await supabase.from("customers").delete().eq("id", id);
  revalidatePath("/admin/customers");
  redirect("/admin/customers");
}
