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
