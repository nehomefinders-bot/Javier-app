"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

const PAGE = "/admin/settings/services";
const CATEGORIES = ["wedding", "real_estate", "portrait", "event", "commercial", "other"] as const;

const int = (max: number) =>
  z.preprocess((v) => (v === "" || v === null || v === undefined ? 0 : Number(v)), z.number().int().min(0).max(max));
const money = z.preprocess((v) => {
  const n = Number(String(v ?? "").replace(/[$,\s]/g, "") || 0);
  return Math.round(n * 100);
}, z.number().int().min(0).max(100_000_000));

const serviceSchema = z.object({
  name: z.string().trim().min(1, "Service name is required").max(120),
  description: z
    .string()
    .trim()
    .max(300)
    .optional()
    .transform((v) => (v ? v : null)),
  category: z.enum(CATEGORIES),
  base_price_cents: money,
  currency: z.preprocess((v) => String(v ?? "usd").trim().toLowerCase() || "usd", z.string().min(3).max(8)),
  base_minutes: int(24 * 60),
  prep_buffer_minutes: int(24 * 60),
  uses_property_details: z.preprocess((v) => v === "on" || v === "true", z.boolean()),
  sqft_included: int(100_000),
  minutes_per_extra_1000_sqft: int(600),
  minutes_per_bedroom: int(240),
  minutes_per_bathroom: int(240),
  sort_order: int(1000),
  active: z.preprocess((v) => v === "on" || v === "true", z.boolean()),
});

const addonSchema = z.object({
  name: z.string().trim().min(1, "Add-on name is required").max(120),
  description: z
    .string()
    .trim()
    .max(300)
    .optional()
    .transform((v) => (v ? v : null)),
  minutes: int(24 * 60),
  price_cents: money,
  category: z.preprocess((v) => (v === "" || v === "all" ? null : v), z.enum(CATEGORIES).nullable()),
  sort_order: int(1000),
  active: z.preprocess((v) => v === "on" || v === "true", z.boolean()),
});

const read = (fd: FormData, keys: string[]) => Object.fromEntries(keys.map((k) => [k, fd.get(k) ?? undefined]));

function fail(msg: string, anchor = ""): never {
  redirect(`${PAGE}?error=${encodeURIComponent(msg)}${anchor ? `#${anchor}` : ""}`);
}

const SERVICE_KEYS = [
  "name", "description", "category", "base_price_cents", "currency", "base_minutes", "prep_buffer_minutes", "uses_property_details",
  "sqft_included", "minutes_per_extra_1000_sqft", "minutes_per_bedroom", "minutes_per_bathroom", "sort_order", "active",
];
const ADDON_KEYS = ["name", "description", "minutes", "price_cents", "category", "sort_order", "active"];

export async function saveService(serviceId: string | null, formData: FormData) {
  await requireAdmin();
  const parsed = serviceSchema.safeParse(read(formData, SERVICE_KEYS));
  if (!parsed.success) fail(parsed.error.issues[0]?.message ?? "Check the service fields", serviceId ? `s-${serviceId}` : "new-service");
  const supabase = await createClient();
  const { error } = serviceId
    ? await supabase.from("services").update(parsed.data).eq("id", serviceId)
    : await supabase.from("services").insert(parsed.data);
  if (error) fail("Could not save the service");
  revalidatePath(PAGE);
  redirect(`${PAGE}?saved=service${serviceId ? `#s-${serviceId}` : ""}`);
}

export async function deleteService(serviceId: string) {
  await requireAdmin();
  const supabase = await createClient();
  await supabase.from("services").delete().eq("id", serviceId); // projects keep their details; link is cleared
  revalidatePath(PAGE);
  redirect(`${PAGE}?saved=deleted`);
}

export async function saveAddon(addonId: string | null, formData: FormData) {
  await requireAdmin();
  const parsed = addonSchema.safeParse(read(formData, ADDON_KEYS));
  if (!parsed.success) fail(parsed.error.issues[0]?.message ?? "Check the add-on fields", "addons");
  const supabase = await createClient();
  const { error } = addonId
    ? await supabase.from("service_addons").update(parsed.data).eq("id", addonId)
    : await supabase.from("service_addons").insert(parsed.data);
  if (error) fail("Could not save the add-on", "addons");
  revalidatePath(PAGE);
  redirect(`${PAGE}?saved=addon#addons`);
}

export async function deleteAddon(addonId: string) {
  await requireAdmin();
  const supabase = await createClient();
  await supabase.from("service_addons").delete().eq("id", addonId);
  revalidatePath(PAGE);
  redirect(`${PAGE}?saved=deleted#addons`);
}
