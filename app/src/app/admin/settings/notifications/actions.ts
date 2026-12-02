"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { updateSchedulingSettings } from "@/lib/scheduling/settings";

const PAGE = "/admin/settings/notifications";

const schema = z.object({
  notification_email: z.string().trim().email("Enter a valid notification email").max(320),
  auto_confirm_online_bookings: z.preprocess((v) => v === "on" || v === "true" || v === true, z.boolean()),
});

export async function saveNotifications(formData: FormData) {
  await requireAdmin();
  const parsed = schema.safeParse({
    notification_email: formData.get("notification_email"),
    auto_confirm_online_bookings: formData.get("auto_confirm_online_bookings"),
  });
  if (!parsed.success) {
    redirect(`${PAGE}?error=${encodeURIComponent(parsed.error.issues[0]?.message ?? "Check the fields")}`);
  }
  try {
    await updateSchedulingSettings(parsed.data);
  } catch (e) {
    console.error(e);
    redirect(`${PAGE}?error=${encodeURIComponent("Could not save notification settings")}`);
  }
  revalidatePath(PAGE);
  revalidatePath("/admin/settings/scheduling");
  redirect(`${PAGE}?saved=1`);
}
