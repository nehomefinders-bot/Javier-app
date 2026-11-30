import { requireAdmin } from "@/lib/auth";
import { getBusinessProfile } from "@/lib/business-profile";
import { BusinessProfileView } from "./BusinessProfileView";
import "./settings.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Business Profile – Javier Rosa Photography" };

/** Settings > Business Profile (admin only). Feeds invoices and the client portal. */
export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; error?: string; section?: string }>;
}) {
  const session = await requireAdmin();
  const { saved, error, section } = await searchParams;
  const p = await getBusinessProfile();
  return <BusinessProfileView p={p} email={session.email} saved={saved} error={error} section={section} />;
}
