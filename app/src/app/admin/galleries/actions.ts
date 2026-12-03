"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { ensureGalleryForProject, setGalleryAccess } from "@/lib/galleries";

/** Opens the project's gallery, creating it the first time. */
export async function openGallery(formData: FormData) {
  await requireAdmin();
  const projectId = String(formData.get("project_id") ?? "");
  const title = String(formData.get("title") ?? "").trim() || null;
  if (!/^[0-9a-f-]{36}$/i.test(projectId)) redirect("/admin/galleries?error=Choose+a+project");
  const galleryId = await ensureGalleryForProject(projectId, title);
  revalidatePath("/admin/galleries");
  redirect(`/admin/galleries/${galleryId}`);
}

export async function toggleAccess(galleryId: string, grant: boolean) {
  const session = await requireAdmin();
  await setGalleryAccess(galleryId, grant, session.userId);
  revalidatePath(`/admin/galleries/${galleryId}`);
  revalidatePath("/admin/galleries");
}

/* ---------------- A7: delivery ---------------- */

function back(galleryId: string, params: Record<string, string>): never {
  revalidatePath(`/admin/galleries/${galleryId}`);
  revalidatePath("/admin/galleries");
  redirect(`/admin/galleries/${galleryId}?${new URLSearchParams(params).toString()}`);
}

/** Manual release (cash, check, VIP...). Logged with who and why, then the client is emailed. */
export async function releaseNow(galleryId: string, formData: FormData) {
  const session = await requireAdmin();
  const note = String(formData.get("note") ?? "").trim().slice(0, 300) || null;
  const { releaseGallery, DeliveryError } = await import("@/lib/delivery");
  let msg: string;
  try {
    const result = await releaseGallery(galleryId, { actorId: session.userId, note, sendEmail: formData.get("email") === "on" });
    msg = !result.released
      ? "Gallery was already released."
      : result.email?.status === "sent"
        ? "Gallery released and the client was emailed."
        : result.email
          ? `Gallery released. Email not sent (${result.email.status.replace(/_/g, " ")}).`
          : "Gallery released.";
  } catch (e) {
    if (e instanceof DeliveryError) back(galleryId, { error: e.message });
    throw e;
  }
  back(galleryId, { ok: msg });
}

export async function relockNow(galleryId: string) {
  const session = await requireAdmin();
  const { relockGallery } = await import("@/lib/delivery");
  await relockGallery(galleryId, session.userId);
  back(galleryId, { ok: "Manual release undone." });
}

export async function sendReadyEmailNow(galleryId: string) {
  await requireAdmin();
  const { sendGalleryReadyEmail } = await import("@/lib/delivery");
  const r = await sendGalleryReadyEmail(galleryId, { force: true });
  if (r.status === "sent") back(galleryId, { ok: "“Photos ready” email sent to the client." });
  back(galleryId, { error: `Email not sent: ${r.error ?? r.status.replace(/_/g, " ")}` });
}
