"use client";

import { useState, useTransition } from "react";
import { addonsForMany, estimateMany, formatDuration, type AddonRule, type ServiceRule } from "@/lib/job-time";
import { submitIntakeAction, type SubmitState } from "./actions";

const GUEST_COUNTS = ["Just us two", "Under 50", "50 to 100", "100 to 150", "150 to 200", "200+"];
const HEARD = ["Instagram", "Facebook", "Google", "A friend or family member", "Wedding venue / vendor", "Real estate agent", "Past client", "Other"];
const PROPERTY_TYPES = ["Single-family home", "Condo / apartment", "Townhouse", "Multi-family", "Land / lot", "Commercial"];

type Done = Extract<SubmitState, { ok: true }>["result"];

/** Javier's "Check your date" inquiry form, with the job-time estimate. */
export function IntakeForm({
  services,
  addons,
  contactName,
}: {
  services: ServiceRule[];
  addons: AddonRule[];
  contactName: string;
}) {
  const [picked, setPicked] = useState<string[]>([]);
  const [f, setF] = useState({
    name: "",
    partner_name: "",
    email: "",
    phone: "",
    event_date: "",
    venue: "",
    guest_count: "",
    heard_about: "",
    plans: "",
    property_address: "",
    property_type: "",
    sqft: "",
    bedrooms: "",
    bathrooms: "",
    occupancy: "",
    website: "",
  });
  const [addonIds, setAddonIds] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const [pending, start] = useTransition();

  const chosen = services.filter((s) => picked.includes(s.id));
  const needsProperty = chosen.some((s) => s.uses_property_details);
  const usableAddons = addonsForMany(chosen, addons);
  const chosenAddons = usableAddons.filter((a) => addonIds.includes(a.id));
  const estimate = estimateMany(
    chosen,
    needsProperty ? { sqft: Number(f.sqft) || null, bedrooms: Number(f.bedrooms) || null, bathrooms: Number(f.bathrooms) || null } : {},
    chosenAddons,
  );

  const set =
    (k: keyof typeof f, clean?: (v: string) => string) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
      setError(null);
      setF((s) => ({ ...s, [k]: clean ? clean(e.target.value) : e.target.value }));
    };
  const digits = (v: string) => v.replace(/[^\d]/g, "");

  function toggle(id: string) {
    setError(null);
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!picked.length) return setError("Choose what you're planning.");
    if (needsProperty && !f.property_address.trim()) return setError("Enter the property address.");
    if (needsProperty && !(Number(f.sqft) > 0)) return setError("Enter the property's approximate square footage.");

    const payload = {
      ...f,
      service_ids: picked,
      addon_ids: chosenAddons.map((a) => a.id),
      ...(needsProperty ? {} : { property_address: "", property_type: "", sqft: "", bedrooms: "", bathrooms: "", occupancy: "" }),
    };
    start(async () => {
      const res = await submitIntakeAction(JSON.stringify(payload));
      if (res.ok) {
        setDone(res.result);
        document.getElementById("jr-inquiry")?.scrollIntoView({ behavior: "smooth" });
      } else setError(res.error);
    });
  }

  if (done) {
    return (
      <div className="jr-done">
        <p className="jr-eyebrow">Inquiry received</p>
        <h2 className="jr-title">
          Thank you, <em>{done.firstName}</em>
        </h2>
        <p className="jr-lead">
          Your inquiry for {done.serviceName} is with {contactName}. You&apos;ll hear back soon to confirm your date.
        </p>
        {done.estimate.minutes > 0 && (
          <p className="jr-est-line">
            Estimated time: <strong>{formatDuration(done.estimate.minutes)}</strong>
          </p>
        )}
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="jr-form">
      <p className="jr-eyebrow">Inquiry form</p>
      <h2 className="jr-title">
        Check <em>your date</em>
      </h2>
      <p className="jr-lead">Fields marked * are required.</p>

      <div className="jr-grid">
        <label className="jr-field">
          <span>Your name *</span>
          <input value={f.name} onChange={set("name")} required maxLength={200} autoComplete="name" placeholder="First & last name" />
        </label>
        <label className="jr-field">
          <span>Partner&apos;s name</span>
          <input value={f.partner_name} onChange={set("partner_name")} maxLength={200} placeholder="If it's a couple's session" />
        </label>
        <label className="jr-field">
          <span>Email *</span>
          <input type="email" value={f.email} onChange={set("email")} required maxLength={320} autoComplete="email" placeholder="you@email.com" />
        </label>
        <label className="jr-field">
          <span>Phone</span>
          <input type="tel" value={f.phone} onChange={set("phone")} maxLength={40} autoComplete="tel" placeholder="(555) 555-5555" />
        </label>

        <fieldset className="jr-field jr-span">
          <legend>What are you planning? *</legend>
          <div className="jr-chips">
            {services.map((s) => (
              <button
                type="button"
                key={s.id}
                className={`jr-chip${picked.includes(s.id) ? " on" : ""}`}
                aria-pressed={picked.includes(s.id)}
                onClick={() => toggle(s.id)}
              >
                {s.name}
              </button>
            ))}
          </div>
        </fieldset>

        {needsProperty && (
          <div className="jr-span jr-property">
            <p className="jr-sub">About the property</p>
            <div className="jr-grid">
              <label className="jr-field jr-span">
                <span>Property address *</span>
                <input value={f.property_address} onChange={set("property_address")} maxLength={500} autoComplete="street-address" placeholder="Street, city, state, zip" />
              </label>
              <label className="jr-field">
                <span>Property type</span>
                <select value={f.property_type} onChange={set("property_type")}>
                  <option value="">Select</option>
                  {PROPERTY_TYPES.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              </label>
              <label className="jr-field">
                <span>Square footage *</span>
                <input inputMode="numeric" value={f.sqft} onChange={set("sqft", digits)} placeholder="e.g. 2200" />
              </label>
              <label className="jr-field">
                <span>Bedrooms</span>
                <input inputMode="numeric" value={f.bedrooms} onChange={set("bedrooms", digits)} placeholder="e.g. 3" />
              </label>
              <label className="jr-field">
                <span>Bathrooms</span>
                <input inputMode="decimal" value={f.bathrooms} onChange={set("bathrooms", (v) => v.replace(/[^\d.]/g, ""))} placeholder="e.g. 2.5" />
              </label>
              <label className="jr-field jr-span">
                <span>The property will be</span>
                <select value={f.occupancy} onChange={set("occupancy")}>
                  <option value="">Select</option>
                  <option>Vacant</option>
                  <option>Occupied</option>
                  <option>Staged</option>
                </select>
              </label>
            </div>
          </div>
        )}

        {usableAddons.length > 0 && (
          <fieldset className="jr-field jr-span">
            <legend>Add-ons</legend>
            <div className="jr-chips">
              {usableAddons.map((a) => (
                <button
                  type="button"
                  key={a.id}
                  className={`jr-chip small${addonIds.includes(a.id) ? " on" : ""}`}
                  aria-pressed={addonIds.includes(a.id)}
                  onClick={() => setAddonIds((ids) => (ids.includes(a.id) ? ids.filter((x) => x !== a.id) : [...ids, a.id]))}
                >
                  {a.name}
                </button>
              ))}
            </div>
          </fieldset>
        )}

        {chosen.length > 0 && (
          <div className="jr-span jr-estimate" aria-live="polite">
            <span>Estimated time{needsProperty ? " on site" : ""}</span>
            <strong>{formatDuration(estimate.minutes)}</strong>
            <small>{estimate.lines.map((l) => `${l.label} ${formatDuration(l.minutes)}`).join("  ·  ")}</small>
          </div>
        )}

        <label className="jr-field">
          <span>Event date</span>
          <input type="date" value={f.event_date} onChange={set("event_date")} min={new Date().toISOString().slice(0, 10)} />
        </label>
        <label className="jr-field">
          <span>Venue / location</span>
          <input value={f.venue} onChange={set("venue")} maxLength={300} placeholder={'Venue, city or "not sure yet"'} />
        </label>
        <label className="jr-field">
          <span>Guest count</span>
          <select value={f.guest_count} onChange={set("guest_count")}>
            <option value="">Select</option>
            {GUEST_COUNTS.map((g) => (
              <option key={g}>{g}</option>
            ))}
          </select>
        </label>
        <label className="jr-field">
          <span>How did you hear about me?</span>
          <select value={f.heard_about} onChange={set("heard_about")}>
            <option value="">Select</option>
            {HEARD.map((h) => (
              <option key={h}>{h}</option>
            ))}
          </select>
        </label>
        <label className="jr-field jr-span">
          <span>Tell me about your plans *</span>
          <textarea value={f.plans} onChange={set("plans")} required maxLength={4000} placeholder="Your vision, timeline, must-have moments, questions…" />
        </label>
        {/* spam trap: hidden from people */}
        <label className="jr-hp" aria-hidden="true">
          Website
          <input tabIndex={-1} autoComplete="off" value={f.website} onChange={set("website")} />
        </label>
      </div>

      {error && <p className="jr-error">{error}</p>}

      <div className="jr-submit">
        <button type="submit" className="jr-btn" disabled={pending}>
          {pending ? "Sending…" : "Send inquiry"}
        </button>
        <p>Your details go straight to {contactName} and are never shared.</p>
      </div>
    </form>
  );
}
