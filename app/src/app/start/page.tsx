import { EMPTY_PROFILE, type BusinessProfile } from "@/lib/business-profile";
import { getCatalog } from "@/lib/intake";
import { getSchedulingSettings } from "@/lib/scheduling/settings";
import { createAdminClient } from "@/lib/supabase/admin";
import { IntakeForm } from "./IntakeForm";
import "./intake.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Check your date", robots: { index: false, follow: false } };

/**
 * Public inquiry form: /start  (Javier's "Check your date" design)
 * ?embed=1 drops the page frame so it sits inside a website or GHL iframe.
 */
export default async function StartPage({ searchParams }: { searchParams: Promise<{ embed?: string }> }) {
  const { embed } = await searchParams;
  const db = createAdminClient();
  const [{ data: profile }, catalog, scheduling] = await Promise.all([
    db.from("business_profile").select("*").eq("id", true).maybeSingle<BusinessProfile>(),
    getCatalog(),
    getSchedulingSettings(),
  ]);
  const biz = profile ?? EMPTY_PROFILE;
  const contactName = biz.rep_first_name || biz.friendly_name.split(" ")[0] || "us";

  return (
    <main className={`jr-page${embed === "1" ? " embed" : ""}`} id="jr-inquiry">
      {/* eslint-disable-next-line @next/next/no-page-custom-font */}
      <link
        rel="stylesheet"
        href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,400;0,500;1,400&family=Jost:wght@300;400;500&display=swap"
      />
      <div className="jr-wrap">
        {catalog.services.length === 0 ? (
          <p className="jr-lead">Online inquiries aren&apos;t open right now. Please contact us directly.</p>
        ) : (
          <IntakeForm services={catalog.services} addons={catalog.addons} contactName={contactName} bookingWindowDays={scheduling.online_booking_window_days} />
        )}
      </div>
    </main>
  );
}
