"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import {
  createDraftInvoice,
  deleteDraftInvoice,
  recordManualPayment,
  saveInvoice,
  sendInvoice,
  voidInvoice,
} from "@/lib/invoices";

const page = (id: string) => `/admin/invoices/${id}`;

function back(id: string, error: unknown): never {
  const msg = error instanceof Error ? error.message : "Something went wrong";
  redirect(`${page(id)}?error=${encodeURIComponent(msg)}`);
}

function refresh(id: string) {
  revalidatePath(page(id));
  revalidatePath("/admin/invoices");
  revalidatePath("/admin/galleries");
}

export async function newInvoice(formData: FormData) {
  await requireAdmin();
  const projectId = String(formData.get("project_id") ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(projectId)) redirect("/admin/invoices?error=Choose+a+project");
  let id: string;
  try {
    id = await createDraftInvoice(projectId);
  } catch (e) {
    redirect(`/admin/invoices?error=${encodeURIComponent((e as Error).message)}`);
  }
  revalidatePath("/admin/invoices");
  redirect(page(id));
}

const saveSchema = z.object({
  description: z.string().trim().max(200).nullable(),
  due_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable(),
  notes: z.string().trim().max(2000).nullable(),
  items: z
    .array(
      z.object({
        description: z.string().max(300),
        quantity: z.number().positive().max(100000),
        unit_amount_cents: z.number().int().min(0).max(100_000_000),
      }),
    )
    .max(100),
});

/** Called by the invoice editor with its state as JSON. */
export async function saveInvoiceAction(invoiceId: string, json: string): Promise<{ error?: string }> {
  await requireAdmin();
  let parsed;
  try {
    parsed = saveSchema.safeParse(JSON.parse(json));
  } catch {
    return { error: "Invalid invoice data" };
  }
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the line items" };
  try {
    await saveInvoice(invoiceId, parsed.data);
  } catch (e) {
    return { error: (e as Error).message };
  }
  refresh(invoiceId);
  return {};
}

export async function sendInvoiceAction(invoiceId: string) {
  await requireAdmin();
  try {
    await sendInvoice(invoiceId);
  } catch (e) {
    back(invoiceId, e);
  }
  refresh(invoiceId);
  redirect(`${page(invoiceId)}?saved=sent`);
}

export async function voidInvoiceAction(invoiceId: string) {
  await requireAdmin();
  try {
    await voidInvoice(invoiceId);
  } catch (e) {
    back(invoiceId, e);
  }
  refresh(invoiceId);
  redirect(`${page(invoiceId)}?saved=void`);
}

export async function deleteInvoiceAction(invoiceId: string) {
  await requireAdmin();
  let projectId: string;
  try {
    projectId = await deleteDraftInvoice(invoiceId);
  } catch (e) {
    back(invoiceId, e);
  }
  revalidatePath("/admin/invoices");
  redirect(`/admin/projects/${projectId}?saved=1`);
}

export async function markPaidAction(invoiceId: string, formData: FormData) {
  const session = await requireAdmin();
  const method = z.enum(["cash", "check", "bank_transfer", "other"]).safeParse(formData.get("method"));
  if (!method.success) back(invoiceId, new Error("Choose how it was paid"));
  const note = String(formData.get("note") ?? "").trim().slice(0, 300) || null;
  try {
    await recordManualPayment(invoiceId, method.data, note, session.userId);
  } catch (e) {
    back(invoiceId, e);
  }
  refresh(invoiceId);
  redirect(`${page(invoiceId)}?saved=paid`);
}
