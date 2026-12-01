/* eslint-disable @next/next/no-img-element */
import { EMPTY_PROFILE, type BusinessProfile } from "@/lib/business-profile";
import { getCatalog } from "@/lib/intake";
import { createAdminClient } from "@/lib/supabase/admin";
import { IntakeForm } from "./IntakeForm";
import "./intake.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Request a shoot", robots: { index: false, follow: false } };

/**
 * Public client intake form: /start
 * Add ?embed=1 to drop the page header (for an iframe on a website or GHL).
 */
export default async function StartPage({ searchParams }: { searchParams: Promise<{ embed?: string }> }) {
  const { embed } = await searchParams;
  const db = createAdminClient();
  const [{ data: profile }, catalog] = await Promise.all([
    db.from("business_profile").select("*").eq("id", true).maybeSingle<BusinessProfile>(),
    getCatalog(),
  ]);
  const biz = profile ?? EMPTY_PROFILE;
  const isEmbed = embed === "1";

  return (
    <main className={`in-wrap${isEmbed ? " embed" : ""}`}>
      {!isEmbed && (
        <header className="in-head">
          {biz.logo_url && <img src={biz.logo_url} alt={biz.friendly_name} />}
          <div>
            <h1>Request a shoot</h1>
            <p>{biz.friendly_name}. Tell us about the job and see how long it will take.</p>
          </div>
        </header>
      )}
      {catalog.services.length === 0 ? (
        <div className="in-card">
          <p>Online requests aren&apos;t open right now. Please contact us directly{biz.phone ? ` at ${biz.phone}` : ""}.</p>
        </div>
      ) : (
        <IntakeForm services={catalog.services} addons={catalog.addons} businessName={biz.friendly_name} />
      )}
      {!isEmbed && (biz.phone || biz.email) && (
        <p className="in-foot">
          Questions? {biz.phone}
          {biz.phone && biz.email ? " · " : ""}
          {biz.email}
        </p>
      )}
    </main>
  );
}
