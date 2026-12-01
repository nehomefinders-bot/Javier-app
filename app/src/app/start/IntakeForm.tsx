"use client";

import { useMemo, useState, useTransition } from "react";
import { addonsFor, estimateJob, formatDuration, type AddonRule, type ServiceRule } from "@/lib/job-time";
import { submitIntakeAction, type SubmitState } from "./actions";

const CATEGORY_LABEL: Record<string, string> = {
  real_estate: "Real estate",
  portrait: "Portraits",
  event: "Events",
  commercial: "Commercial",
  other: "Other",
};

const PROPERTY_TYPES = ["Single-family home", "Condo / apartment", "Townhouse", "Multi-family", "Land / lot", "Commercial"];
const HEARD = ["Google", "Instagram / Facebook", "Zillow", "Referral from an agent", "Past client", "Other"];

type Step = 1 | 2 | 3;

export function IntakeForm({
  services,
  addons,
  businessName,
}: {
  services: ServiceRule[];
  addons: AddonRule[];
  businessName: string;
}) {
  const [step, setStep] = useState<Step>(1);
  const [serviceId, setServiceId] = useState<string>("");
  const [propertyType, setPropertyType] = useState("");
  const [sqft, setSqft] = useState("");
  const [beds, setBeds] = useState("");
  const [baths, setBaths] = useState("");
  const [occupancy, setOccupancy] = useState("");
  const [addonIds, setAddonIds] = useState<string[]>([]);
  const [contact, setContact] = useState({
    name: "",
    email: "",
    phone: "",
    address: "",
    preferred_dates: "",
    access_notes: "",
    heard_about: "",
    notes: "",
    website: "",
  });
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Extract<SubmitState, { ok: true }>["result"] | null>(null);
  const [pending, start] = useTransition();

  const service = services.find((s) => s.id === serviceId) ?? null;
  const usable = service ? addonsFor(service, addons) : [];
  const chosen = usable.filter((a) => addonIds.includes(a.id));
  const estimate = useMemo(
    () =>
      service
        ? estimateJob(service, { sqft: Number(sqft) || null, bedrooms: Number(beds) || null, bathrooms: Number(baths) || null }, chosen)
        : null,
    [service, sqft, beds, baths, chosen],
  );
  const needsProperty = Boolean(service?.uses_property_details);
  const steps: Step[] = needsProperty ? [1, 2, 3] : [1, 3];

  function next() {
    setError(null);
    if (step === 1) {
      if (!service) return setError("Choose a service to continue.");
      return setStep(needsProperty ? 2 : 3);
    }
    if (step === 2) {
      if (!(Number(sqft) > 0)) return setError("Enter the approximate square footage.");
      return setStep(3);
    }
  }

  function back() {
    setError(null);
    setStep(step === 3 && needsProperty ? 2 : 1);
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const payload = {
      service_id: serviceId,
      property_type: needsProperty ? propertyType : "",
      sqft: needsProperty ? sqft : "",
      bedrooms: needsProperty ? beds : "",
      bathrooms: needsProperty ? baths : "",
      occupancy: needsProperty ? occupancy : "",
      addon_ids: chosen.map((a) => a.id),
      ...contact,
    };
    start(async () => {
      const res = await submitIntakeAction(JSON.stringify(payload));
      if (res.ok) {
        setDone(res.result);
        window.scrollTo({ top: 0, behavior: "smooth" });
      } else setError(res.error);
    });
  }

  const set = (k: keyof typeof contact) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    setError(null);
    setContact((c) => ({ ...c, [k]: e.target.value }));
  };

  if (done) {
    return (
      <div className="in-card in-done">
        <div className="in-check" aria-hidden="true">✓</div>
        <h2>Thank you, {done.firstName}!</h2>
        <p>
          We&apos;ve received your request for <strong>{done.serviceName}</strong>.
        </p>
        <p className="in-est-big">
          Estimated time on site: <strong>{formatDuration(done.estimate.minutes)}</strong>
        </p>
        <p className="muted">{businessName} will contact you shortly to confirm the date and time.</p>
      </div>
    );
  }

  return (
    <div className="in-layout">
      <div className="in-card">
        <ol className="in-steps">
          {steps.map((s, i) => (
            <li key={s} className={s === step ? "on" : steps.indexOf(step) > i ? "past" : undefined}>
              <span>{i + 1}</span>
              {s === 1 ? "Service" : s === 2 ? "Property" : "Your details"}
            </li>
          ))}
        </ol>

        {step === 1 && (
          <section>
            <h2>What do you need?</h2>
            <div className="in-services">
              {services.map((s) => (
                <button
                  type="button"
                  key={s.id}
                  className={`in-service${s.id === serviceId ? " on" : ""}`}
                  onClick={() => {
                    setServiceId(s.id);
                    setAddonIds([]);
                    setError(null);
                  }}
                  aria-pressed={s.id === serviceId}
                >
                  <span className="in-cat">{CATEGORY_LABEL[s.category] ?? s.category}</span>
                  <strong>{s.name}</strong>
                  {s.description && <span className="muted">{s.description}</span>}
                </button>
              ))}
            </div>
            {service && usable.length > 0 && !needsProperty && (
              <AddonPicker addons={usable} chosen={addonIds} onChange={setAddonIds} />
            )}
          </section>
        )}

        {step === 2 && service && (
          <section>
            <h2>About the property</h2>
            <div className="in-grid">
              <label className="span-2">
                Property type
                <select value={propertyType} onChange={(e) => setPropertyType(e.target.value)}>
                  <option value="">Select…</option>
                  {PROPERTY_TYPES.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              </label>
              <label className="span-2">
                Approximate square footage *
                <input inputMode="numeric" value={sqft} onChange={(e) => { setSqft(e.target.value.replace(/[^\d]/g, "")); setError(null); }} placeholder="e.g. 2,200" />
              </label>
              <label>
                Bedrooms
                <input inputMode="numeric" value={beds} onChange={(e) => setBeds(e.target.value.replace(/[^\d]/g, ""))} placeholder="e.g. 3" />
              </label>
              <label>
                Bathrooms
                <input inputMode="decimal" value={baths} onChange={(e) => setBaths(e.target.value.replace(/[^\d.]/g, ""))} placeholder="e.g. 2.5" />
              </label>
              <label className="span-2">
                Will the property be…
                <select value={occupancy} onChange={(e) => setOccupancy(e.target.value)}>
                  <option value="">Select…</option>
                  <option>Vacant</option>
                  <option>Occupied</option>
                  <option>Staged</option>
                </select>
              </label>
            </div>
            {usable.length > 0 && <AddonPicker addons={usable} chosen={addonIds} onChange={setAddonIds} />}
          </section>
        )}

        {step === 3 && service && (
          <form onSubmit={submit} id="in-form">
            <h2>Your details</h2>
            <div className="in-grid">
              <label className="span-2">
                Full name *
                <input value={contact.name} onChange={set("name")} required autoComplete="name" maxLength={200} />
              </label>
              <label>
                Email *
                <input type="email" value={contact.email} onChange={set("email")} required autoComplete="email" maxLength={320} />
              </label>
              <label>
                Phone *
                <input type="tel" value={contact.phone} onChange={set("phone")} required autoComplete="tel" maxLength={40} />
              </label>
              <label className="span-2">
                {needsProperty ? "Property address *" : "Shoot location / address *"}
                <input value={contact.address} onChange={set("address")} required autoComplete="street-address" placeholder="Street, city, state, zip" maxLength={500} />
              </label>
              <label className="span-2">
                Preferred dates and times
                <input value={contact.preferred_dates} onChange={set("preferred_dates")} placeholder="e.g. Tue or Wed morning next week" maxLength={300} />
              </label>
              {needsProperty && (
                <label className="span-2">
                  Access instructions
                  <textarea value={contact.access_notes} onChange={set("access_notes")} placeholder="Lockbox code, gate code, who will be there…" maxLength={1000} />
                </label>
              )}
              <label className="span-2">
                Anything else we should know?
                <textarea value={contact.notes} onChange={set("notes")} maxLength={2000} />
              </label>
              <label className="span-2">
                How did you hear about us?
                <select value={contact.heard_about} onChange={set("heard_about")}>
                  <option value="">Select…</option>
                  {HEARD.map((h) => (
                    <option key={h}>{h}</option>
                  ))}
                </select>
              </label>
              {/* spam trap: hidden from people */}
              <label className="in-hp" aria-hidden="true">
                Website
                <input tabIndex={-1} autoComplete="off" value={contact.website} onChange={set("website")} />
              </label>
            </div>
          </form>
        )}

        {error && <p className="in-error">{error}</p>}

        <div className="in-nav">
          {step !== 1 ? (
            <button type="button" className="secondary" onClick={back} disabled={pending}>
              Back
            </button>
          ) : (
            <span />
          )}
          {step === 3 ? (
            <button key="send" type="submit" form="in-form" disabled={pending}>
              {pending ? "Sending…" : "Send request"}
            </button>
          ) : (
            <button key="continue" type="button" onClick={next}>
              Continue
            </button>
          )}
        </div>
      </div>

      <aside className="in-card in-estimate" aria-live="polite">
        <span className="in-label">Estimated time on site</span>
        <div className="in-time">{estimate ? formatDuration(estimate.minutes) : "—"}</div>
        {estimate ? (
          <ul>
            {estimate.lines.map((l) => (
              <li key={l.label}>
                <span>{l.label}</span>
                <span>{l.minutes} min</span>
              </li>
            ))}
            {estimate.minutes !== estimate.rawMinutes && (
              <li className="muted">
                <span>Rounded up to the next 15 min</span>
                <span />
              </li>
            )}
          </ul>
        ) : (
          <p className="muted">Choose a service to see how long the job will take.</p>
        )}
      </aside>
    </div>
  );
}

function AddonPicker({
  addons,
  chosen,
  onChange,
}: {
  addons: AddonRule[];
  chosen: string[];
  onChange: (ids: string[]) => void;
}) {
  return (
    <div className="in-addons">
      <span className="in-label">Add-ons</span>
      {addons.map((a) => (
        <label key={a.id} className="in-addon">
          <input
            type="checkbox"
            checked={chosen.includes(a.id)}
            onChange={(e) => onChange(e.target.checked ? [...chosen, a.id] : chosen.filter((x) => x !== a.id))}
          />
          <span>
            <strong>{a.name}</strong>
            {a.description && <span className="muted"> · {a.description}</span>}
          </span>
          <span className="muted">+{a.minutes} min</span>
        </label>
      ))}
    </div>
  );
}
