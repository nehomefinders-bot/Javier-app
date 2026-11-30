"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const PAGE = "/admin/settings";
const BUCKET = "branding";
const MAX_LOGO_BYTES = 2.5 * 1024 * 1024;
const LOGO_TYPES: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};

/** "" -> null, trimmed, max length */
const opt = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : null));

const optEmail = z
  .string()
  .trim()
  .max(320)
  .optional()
  .transform((v) => (v ? v.toLowerCase() : null))
  .refine((v) => v === null || z.string().email().safeParse(v).success, "Enter a valid email address");

const optPhone = z
  .string()
  .trim()
  .max(40)
  .optional()
  .transform((v) => (v ? v : null))
  .refine((v) => v === null || /^[+()\-.\s\d]{7,}$/.test(v), "Enter a valid phone number");

const optUrl = z
  .string()
  .trim()
  .max(300)
  .optional()
  .transform((v) => {
    if (!v) return null;
    return /^https?:\/\//i.test(v) ? v : `https://${v}`;
  })
  .refine((v) => v === null || z.string().url().safeParse(v).success, "Enter a valid website address");

const generalSchema = z.object({
  friendly_name: z.string().trim().min(1, "Business name is required").max(200),
  legal_name: opt(200),
  email: optEmail,
  phone: optPhone,
  website: optUrl,
  niche: opt(120),
  currency: z.string().trim().length(3).toUpperCase(),
  timezone: z.string().trim().min(1).max(64),
});

const addressSchema = z.object({
  address_line1: opt(200),
  address_line2: opt(200),
  city: opt(120),
  state: opt(120),
  postal_code: opt(20),
  country: z.string().trim().min(1).max(120),
});

const repSchema = z.object({
  rep_first_name: opt(120),
  rep_last_name: opt(120),
  rep_email: optEmail,
  rep_position: opt(120),
  rep_phone: optPhone,
});

function fields(formData: FormData, keys: string[]) {
  return Object.fromEntries(keys.map((k) => [k, (formData.get(k) as string | null) ?? undefined]));
}

function fail(section: string, message: string): never {
  redirect(`${PAGE}?section=${section}&error=${encodeURIComponent(message)}#${section}`);
}

async function save(section: string, values: Record<string, unknown>) {
  const session = await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase
    .from("business_profile")
    .update({ ...values, updated_by: session.userId })
    .eq("id", true);
  if (error) fail(section, "Could not save. Please try again.");
  revalidatePath(PAGE);
  redirect(`${PAGE}?saved=${section}#${section}`);
}

export async function updateGeneral(formData: FormData) {
  await requireAdmin();
  const parsed = generalSchema.safeParse(
    fields(formData, ["friendly_name", "legal_name", "email", "phone", "website", "niche", "currency", "timezone"]),
  );
  if (!parsed.success) fail("general", parsed.error.issues[0]?.message ?? "Check the fields");
  await save("general", parsed.data);
}

export async function updateAddress(formData: FormData) {
  await requireAdmin();
  const parsed = addressSchema.safeParse(
    fields(formData, ["address_line1", "address_line2", "city", "state", "postal_code", "country"]),
  );
  if (!parsed.success) fail("address", parsed.error.issues[0]?.message ?? "Check the fields");
  await save("address", parsed.data);
}

export async function updateRepresentative(formData: FormData) {
  await requireAdmin();
  const parsed = repSchema.safeParse(
    fields(formData, ["rep_first_name", "rep_last_name", "rep_email", "rep_position", "rep_phone"]),
  );
  if (!parsed.success) fail("representative", parsed.error.issues[0]?.message ?? "Check the fields");
  await save("representative", parsed.data);
}

/** Checks the real file type from its first bytes, not just the browser's label. */
function sniffImageType(bytes: Uint8Array): string | null {
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return "image/png";
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (
    bytes.length >= 12 &&
    String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
    String.fromCharCode(...bytes.slice(8, 12)) === "WEBP"
  )
    return "image/webp";
  return null;
}

export async function uploadLogo(formData: FormData) {
  const session = await requireAdmin();
  const file = formData.get("logo");
  if (!(file instanceof File) || file.size === 0) fail("general", "Choose a logo file first");
  if (file.size > MAX_LOGO_BYTES) fail("general", "Logo must be 2.5 MB or smaller");

  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = sniffImageType(bytes);
  if (!type || !LOGO_TYPES[type]) fail("general", "Logo must be a PNG, JPG or WebP image");

  const admin = createAdminClient();
  const path = `logo/${randomUUID()}.${LOGO_TYPES[type]}`;
  const { error: upErr } = await admin.storage
    .from(BUCKET)
    .upload(path, bytes, { contentType: type, cacheControl: "31536000", upsert: false });
  if (upErr) fail("general", "Upload failed. Please try again.");

  const { data: pub } = admin.storage.from(BUCKET).getPublicUrl(path);

  // Swap in the new logo, then remove the old file
  const { data: current } = await admin.from("business_profile").select("logo_path").eq("id", true).maybeSingle();
  const { error } = await admin
    .from("business_profile")
    .update({ logo_path: path, logo_url: pub.publicUrl, updated_by: session.userId })
    .eq("id", true);
  if (error) {
    await admin.storage.from(BUCKET).remove([path]);
    fail("general", "Could not save the logo. Please try again.");
  }
  if (current?.logo_path && current.logo_path !== path) {
    await admin.storage.from(BUCKET).remove([current.logo_path]);
  }

  revalidatePath(PAGE);
  redirect(`${PAGE}?saved=logo#general`);
}

export async function removeLogo() {
  const session = await requireAdmin();
  const admin = createAdminClient();
  const { data: current } = await admin.from("business_profile").select("logo_path").eq("id", true).maybeSingle();
  await admin
    .from("business_profile")
    .update({ logo_path: null, logo_url: null, updated_by: session.userId })
    .eq("id", true);
  if (current?.logo_path) await admin.storage.from(BUCKET).remove([current.logo_path]);
  revalidatePath(PAGE);
  redirect(`${PAGE}?saved=logo-removed#general`);
}
