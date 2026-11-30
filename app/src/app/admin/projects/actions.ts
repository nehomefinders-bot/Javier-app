"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { deleteProjectFiles } from "@/lib/galleries";
import { createClient } from "@/lib/supabase/server";
import { PROJECT_STATUSES } from "@/lib/types";

const projectSchema = z.object({
  title: z.string().trim().min(1, "Project name is required").max(200),
  property_address: z
    .string()
    .trim()
    .max(500)
    .optional()
    .transform((v) => (v ? v : null)),
  status: z.enum(PROJECT_STATUSES as [string, ...string[]]),
});

export async function updateProject(projectId: string, formData: FormData) {
  await requireAdmin();
  const page = `/admin/projects/${projectId}`;
  const parsed = projectSchema.safeParse({
    title: formData.get("title"),
    property_address: formData.get("property_address") ?? undefined,
    status: formData.get("status"),
  });
  if (!parsed.success) redirect(`${page}?error=${encodeURIComponent(parsed.error.issues[0]?.message ?? "Check the fields")}`);

  const supabase = await createClient();
  const { data: project, error } = await supabase
    .from("projects")
    .update(parsed.data)
    .eq("id", projectId)
    .select("id, customer_id")
    .single();
  if (error || !project) redirect(`${page}?error=${encodeURIComponent("Could not save. Please try again.")}`);

  // Keep the gallery name in step with the project name
  await supabase.from("galleries").update({ title: parsed.data.title }).eq("project_id", projectId);

  // Remember a new address on the client's profile
  if (parsed.data.property_address) {
    await supabase
      .from("customer_addresses")
      .upsert(
        { customer_id: project.customer_id, address: parsed.data.property_address },
        { onConflict: "customer_id,address", ignoreDuplicates: true },
      );
  }

  revalidatePath(page);
  revalidatePath(`/admin/customers/${project.customer_id}`);
  revalidatePath("/admin/galleries");
  redirect(`${page}?saved=1`);
}

export async function deleteProject(projectId: string) {
  await requireAdmin();
  const supabase = await createClient();
  const { data: project } = await supabase.from("projects").select("customer_id").eq("id", projectId).maybeSingle();
  if (!project) redirect("/admin/customers");
  await deleteProjectFiles(projectId); // photo files in storage
  await supabase.from("projects").delete().eq("id", projectId); // gallery + photo rows cascade
  revalidatePath(`/admin/customers/${project.customer_id}`);
  revalidatePath("/admin/galleries");
  redirect(`/admin/customers/${project.customer_id}?saved=1`);
}
