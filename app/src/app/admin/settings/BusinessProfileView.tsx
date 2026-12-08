/* eslint-disable @next/next/no-img-element */
import { AppShell } from "@/components/AppShell";
import { addressLines, type BusinessProfile } from "@/lib/business-profile";
import { LogoUploader } from "./LogoUploader";
import { SettingsTabs } from "./SettingsTabs";
import { updateAddress, updateGeneral, updateRepresentative } from "./actions";
import { formatTime12 } from "@/lib/time12";

const CURRENCIES = [
  ["USD", "US Dollar (USD)"],
  ["CAD", "Canadian Dollar (CAD)"],
  ["EUR", "Euro (EUR)"],
  ["GBP", "British Pound (GBP)"],
  ["AUD", "Australian Dollar (AUD)"],
  ["PHP", "Philippine Peso (PHP)"],
];

const TIMEZONES = [
  ["America/New_York", "Eastern Time (ET)"],
  ["America/Chicago", "Central Time (CT)"],
  ["America/Denver", "Mountain Time (MT)"],
  ["America/Phoenix", "Arizona (MST)"],
  ["America/Los_Angeles", "Pacific Time (PT)"],
  ["America/Anchorage", "Alaska Time (AKT)"],
  ["Pacific/Honolulu", "Hawaii Time (HT)"],
  ["Asia/Manila", "Philippines (PHT)"],
];

const NICHES = [
  "Real estate photography",
  "Wedding photography",
  "Portrait photography",
  "Event photography",
  "Commercial photography",
  "Other",
];

const SAVED: Record<string, string> = {
  general: "General information updated.",
  address: "Business address updated.",
  representative: "Authorized representative updated.",
  logo: "Logo updated.",
  "logo-removed": "Logo removed.",
};

function Notice({ section, saved, error, errorSection }: { section: string; saved?: string; error?: string; errorSection?: string }) {
  if (error && errorSection === section) return <p className="alert alert-error">{error}</p>;
  const key =
    saved === section || (section === "general" && saved?.startsWith("logo")) ? saved : null;
  return key ? <p className="alert alert-ok">{SAVED[key]}</p> : null;
}

export function BusinessProfileView({
  p,
  email,
  saved,
  error,
  section,
}: {
  p: BusinessProfile;
  email: string;
  saved?: string;
  error?: string;
  section?: string;
}) {
  const addr = addressLines(p);
  const updated = new Date(p.updated_at);
  const noticeProps = { saved, error, errorSection: section };

  return (
    <AppShell active="settings" email={email}>
      <div className="hero">
        <div>
          <h1>Business Profile</h1>
          <p>Your business details. They appear on invoices, invoice emails and the client portal.</p>
        </div>
      </div>
      <SettingsTabs active="profile" />

      <div className="bp-grid">
        {/* ---------------- Left: General Information ---------------- */}
        <section className="card bp-card" id="general">
          <header className="bp-head">
            <h2>General Information</h2>
          </header>
          <Notice section="general" {...noticeProps} />

          <LogoUploader logoUrl={p.logo_url} />

          <form action={updateGeneral} className="bp-form">
            <div className="bp-fields">
              <label className="span-2">
                Friendly Business Name
                <input name="friendly_name" defaultValue={p.friendly_name} required maxLength={200} />
              </label>
              <label className="span-2">
                Legal Business Name
                <input name="legal_name" defaultValue={p.legal_name ?? ""} maxLength={200} placeholder="As registered, e.g. Javier Rosa Photography LLC" />
              </label>
              <label>
                Business Email
                <input name="email" type="email" defaultValue={p.email ?? ""} placeholder="billing@yourbusiness.com" />
              </label>
              <label>
                Business Phone
                <input name="phone" type="tel" defaultValue={p.phone ?? ""} placeholder="(508) 555-0100" />
              </label>
              <label>
                Business Website
                <input name="website" defaultValue={p.website ?? ""} placeholder="www.javierrosaphotography.com" />
              </label>
              <label>
                Business Niche
                <select name="niche" defaultValue={p.niche ?? ""}>
                  <option value="">Select…</option>
                  {NICHES.map((n) => (
                    <option key={n} value={n}>{n}</option>
                  ))}
                </select>
              </label>
              <label>
                Business Currency
                <select name="currency" defaultValue={p.currency}>
                  {CURRENCIES.map(([v, l]) => (
                    <option key={v} value={v}>{l}</option>
                  ))}
                </select>
              </label>
              <label>
                Time Zone
                <select name="timezone" defaultValue={p.timezone}>
                  {TIMEZONES.map(([v, l]) => (
                    <option key={v} value={v}>{l}</option>
                  ))}
                </select>
              </label>
            </div>
            <div className="bp-actions">
              <button type="submit">Update Information</button>
            </div>
          </form>
        </section>

        {/* ---------------- Right column ---------------- */}
        <div className="bp-side">
          <section className="card bp-card" id="address">
            <header className="bp-head">
              <h2>Business Physical Address</h2>
            </header>
            <Notice section="address" {...noticeProps} />
            <form action={updateAddress} className="bp-form">
              <div className="bp-fields">
                <label className="span-2">
                  Street Address
                  <input name="address_line1" defaultValue={p.address_line1 ?? ""} placeholder="123 Main Street" />
                </label>
                <label className="span-2">
                  Address Line 2
                  <input name="address_line2" defaultValue={p.address_line2 ?? ""} placeholder="Suite, unit (optional)" />
                </label>
                <label>
                  City
                  <input name="city" defaultValue={p.city ?? ""} />
                </label>
                <label>
                  Postal / Zip Code
                  <input name="postal_code" defaultValue={p.postal_code ?? ""} />
                </label>
                <label>
                  State / Province
                  <input name="state" defaultValue={p.state ?? ""} placeholder="e.g. MA" />
                </label>
                <label>
                  Country
                  <input name="country" defaultValue={p.country} required />
                </label>
              </div>
              <div className="bp-actions">
                <button type="submit">Update Information</button>
              </div>
            </form>
          </section>

          <section className="card bp-card" id="representative">
            <header className="bp-head">
              <h2>Authorized Representative</h2>
            </header>
            <Notice section="representative" {...noticeProps} />
            <form action={updateRepresentative} className="bp-form">
              <div className="bp-fields">
                <label>
                  First Name
                  <input name="rep_first_name" defaultValue={p.rep_first_name ?? ""} />
                </label>
                <label>
                  Last Name
                  <input name="rep_last_name" defaultValue={p.rep_last_name ?? ""} />
                </label>
                <label>
                  Representative Email
                  <input name="rep_email" type="email" defaultValue={p.rep_email ?? ""} />
                </label>
                <label>
                  Job Position
                  <input name="rep_position" defaultValue={p.rep_position ?? ""} placeholder="Owner" />
                </label>
                <label className="span-2">
                  Phone Number
                  <input name="rep_phone" type="tel" defaultValue={p.rep_phone ?? ""} />
                </label>
              </div>
              <div className="bp-actions">
                <button type="submit">Update Information</button>
              </div>
            </form>
          </section>
        </div>
      </div>

      {/* ---------------- Invoice header preview ---------------- */}
      <h2>How it looks on an invoice</h2>
      <div className="card bp-invoice">
        <div className="bp-inv-left">
          {p.logo_url ? <img src={p.logo_url} alt="" /> : <div className="bp-inv-nologo">Your logo</div>}
          <div>
            <strong>{p.legal_name || p.friendly_name}</strong>
            {addr.map((l) => (
              <div key={l}>{l}</div>
            ))}
            {p.email && <div>{p.email}</div>}
            {p.phone && <div>{p.phone}</div>}
            {p.website && <div>{p.website.replace(/^https?:\/\//, "")}</div>}
          </div>
        </div>
        <div className="bp-inv-right">
          <div className="bp-inv-title">INVOICE</div>
          <div className="muted">INV-1001 · Sample</div>
          <div className="muted">Amounts in {p.currency}</div>
        </div>
      </div>
      <p className="muted bp-updated">
        Last updated {updated.getTime() > 0 ? `${updated.toLocaleDateString("en-US", { timeZone: p.timezone, dateStyle: "medium" })}, ${formatTime12(updated, p.timezone)}` : "never"}
      </p>
    </AppShell>
  );
}
