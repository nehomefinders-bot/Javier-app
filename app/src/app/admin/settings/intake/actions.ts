"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export async function setRequestStatus(id: string, status: "new" | "reviewed" | "archived") {
  await requireAdmin();
  const supabase = await createClient();
  await supabase.from("intake_submissions").update({ status }).eq("id", id);
  revalidatePath("/admin/settings/intake");
}
