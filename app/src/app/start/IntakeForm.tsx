"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { addonsForMany, estimateMany, formatDuration, type AddonRule, type ServiceRule } from "@/lib/job-time";
import { submitIntakeAction, type SubmitState } from "./actions";

const GUEST_COUNTS = ["Just us two", "Under 50", "50 to 100", "100 to 150", "150 to 200", "200+"];
const HEARD = ["Instagram", "Facebook", "Google", "A friend or family member", "Wedding venue / vendor", "Real estate agent", "Past client", "Other"];
const PROPERTY_TYPES = ["Single-family home", "Condo / apartment", "Townhouse", "Multi-family", "Land / lot", "Commercial"];

type Done = Extract<SubmitState, { ok: true }>["result"];
type Slot = { starts_at: string; ends_at: string };

function easternYmdPlus(days: number): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const y = Number(parts.find((p) => p.type === "year")?.value);
  const m = Number(parts.find((p) => p.type === "month")?.value);
  const d = Number(parts.find((p) => p.type === "day")?.value);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

function formatEasternTime(iso: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));
}

/** Javier's "Check your date" inquiry / booking form, with the job-time estimate. */
export function IntakeForm({
  services,
  addons,
  contactName,
  bookingWindowDays = 60,
}: {
  services: ServiceRule[];
  addons: AddonRule[];
  contactName: string;
  bookingWindowDays?: number;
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
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [done, setDone] = useState<Done | null>(null);
  const [pending, start] = useTransition();
  const [slots, setSlots] = useState<Slot[]>([]);
  const [slotState, setSlotState] = useState<"idle" | "need-address" | "loading" | "ready" | "empty" | "error">("idle");
  const [pickedSlot, setPickedSlot] = useState<Slot | null>(null);
  const [slotTick, setSlotTick] = useState(0);
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);

  const chosen = services.filter((s) => picked.includes(s.id));
  const needsProperty = chosen.some((s) => s.uses_property_details);
  const usableAddons = addonsForMany(chosen, addons);
  const chosenAddons = usableAddons.filter((a) => addonIds.includes(a.id));
  const estimate = estimateMany(
    chosen,
    needsProperty ? { sqft: Number(f.sqft) || null, bedrooms: Number(f.bedrooms) || null, bathrooms: Number(f.bathrooms) || null } : {},
    chosenAddons,
  );
  const prep = chosen.reduce((n, s) => n + (s.prep_buffer_minutes ?? 0), 0);
  const slotMinutes = estimate.minutes + prep;
  const addressForSlots = f.property_address.trim();

  useEffect(() => {
    if (debounce.current) clearTimeout(debounce.current);
    if (!picked.length || !f.event_date) {
      setSlots([]);
      setPickedSlot(null);
      setSlotState("idle");
      return;
    }
    if (needsProperty && !addressForSlots) {
      setSlots([]);
      setPickedSlot(null);
      setSlotState("need-address");
      return;
    }
    if (slotMinutes <= 0) {
      setSlots([]);
      setPickedSlot(null);
      setSlotState("idle");
      return;
    }
    setSlotState("loading");
    setPickedSlot(null);
    const ac = new AbortController();
    debounce.current = setTimeout(() => {
      const qs = new URLSearchParams({
        date: f.event_date,
        minutes: String(Math.max(slotMinutes, 15)),
      });
      if (addressForSlots) qs.set("address", addressForSlots);
      fetch(`/api/appointments/slots?${qs}`, { signal: ac.signal, cache: "no-store" })
        .then((r) => r.json())
        .then((body: { slots?: Slot[]; closed?: boolean; error?: string }) => {
          if (ac.signal.aborted) return;
          if (body.error || !Array.isArray(body.slots)) {
            setSlots([]);
            setSlotState("error");
            return;
          }
          setSlots(body.slots);
          setSlotState(body.closed || body.slots.length === 0 ? "empty" : "ready");
        })
        .catch((err: unknown) => {
          if (ac.signal.aborted || (err instanceof DOMException && err.name === "AbortError")) return;
          setSlots([]);
          setSlotState("error");
        });
    }, 350);
    return () => {
      ac.abort();
      if (debounce.current) clearTimeout(debounce.current);
    };
  }, [f.event_date, addressForSlots, slotMinutes, picked.length, needsProperty, slotTick]);

  const set =
    (k: keyof typeof f, clean?: (v: string) => string) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
      setError(null);
      setFieldErrors((errs) => ({ ...errs, [k]: "" }));
      setF((s) => ({ ...s, [k]: clean ? clean(e.target.value) : e.target.value }));
    };
  const digits = (v: string) => v.replace(/[^\d]/g, "");

  function toggle(id: string) {
    setError(null);
    setFieldErrors((errs) => ({ ...errs, service_ids: "" }));
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const nextErrors: Record<string, string> = {};
    if (!picked.length) nextErrors.service_ids = "Please choose a service to continue.";
    if (!f.name.trim()) nextErrors.name = "Your name is required.";
    if (!f.email.trim()) nextErrors.email = "Enter a valid email.";
    if (needsProperty && !f.property_address.trim()) nextErrors.property_address = "Enter the address / location of the shoot.";
    if (needsProperty && !(Number(f.sqft) > 0)) nextErrors.sqft = "Enter the property's approximate square footage.";
    if (!f.plans.trim()) nextErrors.plans = "Tell us a little about your plans.";
    if (f.event_date && (f.event_date < dateMin || f.event_date > dateMax)) {
      nextErrors.event_date = `Please choose a date on or before ${dateMax}.`;
    }
    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length) {
      setError(Object.values(nextErrors)[0]);
      return;
    }
    setError(null);

    const payload = {
      ...f,
      service_ids: picked,
      addon_ids: chosenAddons.map((a) => a.id),
      starts_at: pickedSlot?.starts_at ?? "",
      ends_at: pickedSlot?.ends_at ?? "",
      venue: f.venue || f.property_address,
      ...(needsProperty ? {} : { property_type: "", sqft: "", bedrooms: "", bathrooms: "", occupancy: "" }),
    };
    start(async () => {
      const res = await submitIntakeAction(JSON.stringify(payload));
      if (res.ok) {
        setDone(res.result);
        document.getElementById("jr-inquiry")?.scrollIntoView({ behavior: "smooth" });
      } else {
        setError(res.error);
        if (res.code === "slot_taken" || res.code === "slot_unavailable") {
          setPickedSlot(null);
          setSlotTick((n) => n + 1);
        }
      }
    });
  }

  if (done) {
    const eyebrow = done.autoConfirmed ? "Booking confirmed" : done.bookingKind === "slot" ? "Request received" : "Inquiry received";
    const lead = done.autoConfirmed
      ? `Your ${done.serviceName}${done.whenLabel ? ` on ${done.whenLabel}` : ""} is confirmed. ${contactName} has the details.`
      : done.bookingKind === "slot"
        ? `Your request for ${done.serviceName}${done.whenLabel ? ` on ${done.whenLabel}` : ""} is with ${contactName}. You'll hear back soon to confirm the time.`
        : `Your inquiry for ${done.serviceName}${done.whenLabel ? ` on ${done.whenLabel}` : ""} is with ${contactName}. You'll hear back soon to confirm your date.`
    return (
      <div className="jr-done">
        <p className="jr-eyebrow">{eyebrow}</p>
        <h2 className="jr-title">
          Thank you, <em>{done.firstName}</em>
        </h2>
        <p className="jr-lead">{lead}</p>
        {done.whenLabel && (
          <p className="jr-est-line">
            {done.bookingKind === "slot" ? "Chosen time: " : "Preferred date: "}
            <strong>{done.whenLabel}</strong>
          </p>
        )}
        {done.emailSent && <p className="jr-est-line">A confirmation email was sent to you.</p>}
        {done.estimate.minutes > 0 && (
          <p className="jr-est-line">
            Estimated time: <strong>{formatDuration(done.estimate.minutes)}</strong>
          </p>
        )}
      </div>
    );
  }

  const dateMin = easternYmdPlus(0);
  const dateMax = easternYmdPlus(Math.max(1, bookingWindowDays) - 1);
  const submitting = pickedSlot ? "Sending request…" : "Sending…";
  const submitLabel = pickedSlot ? "Request this time" : "Send inquiry";

  return (
    <form onSubmit={submit} className="jr-form" noValidate>
      <p className="jr-eyebrow">Inquiry form</p>
      <h2 className="jr-title">
        Check <em>your date</em>
      </h2>
      <p className="jr-lead">Fields marked * are required. Times are shown in Eastern.</p>

      <div className="jr-grid">
        <label className="jr-field">
          <span>Your name *</span>
          <input value={f.name} onChange={set("name")} required maxLength={200} autoComplete="name" placeholder="First & last name" />
          {fieldErrors.name && <p className="jr-field-error">{fieldErrors.name}</p>}
        </label>
        <label className="jr-field">
          <span>Partner&apos;s name</span>
          <input value={f.partner_name} onChange={set("partner_name")} maxLength={200} placeholder="If it's a couple's session" />
        </label>
        <label className="jr-field">
          <span>Email *</span>
          <input type="email" value={f.email} onChange={set("email")} required maxLength={320} autoComplete="email" placeholder="you@email.com" />
          {fieldErrors.email && <p className="jr-field-error">{fieldErrors.email}</p>}
        </label>
        <label className="jr-field">
          <span>Phone</span>
          <input type="tel" value={f.phone} onChange={set("phone")} maxLength={40} autoComplete="tel" placeholder="(555) 555-5555" />
        </label>

        <fieldset className={`jr-field jr-span${fieldErrors.service_ids ? " jr-invalid" : ""}`}>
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
          {fieldErrors.service_ids && <p className="jr-field-error">{fieldErrors.service_ids}</p>}
        </fieldset>

        <label className={`jr-field jr-span${fieldErrors.property_address ? " jr-invalid" : ""}`}>
          <span>Address / location of the shoot{needsProperty ? " *" : ""}</span>
          <input
            value={f.property_address}
            onChange={set("property_address")}
            required={needsProperty}
            maxLength={500}
            autoComplete="street-address"
            placeholder="Street, city, state, zip"
          />
          {fieldErrors.property_address && <p className="jr-field-error">{fieldErrors.property_address}</p>}
        </label>

        {needsProperty && (
          <div className="jr-span jr-property">
            <p className="jr-sub">About the property</p>
            <div className="jr-grid">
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
                {fieldErrors.sqft && <p className="jr-field-error">{fieldErrors.sqft}</p>}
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

        <label className={`jr-field${fieldErrors.event_date ? " jr-invalid" : ""}`}>
          <span>Preferred date</span>
          <input type="date" value={f.event_date} onChange={set("event_date")} min={dateMin} max={dateMax} />
          {fieldErrors.event_date && <p className="jr-field-error">{fieldErrors.event_date}</p>}
        </label>
        <label className="jr-field">
          <span>Venue name (optional)</span>
          <input value={f.venue} onChange={set("venue")} maxLength={300} placeholder={'Venue or "not sure yet"'} />
        </label>

        <div className="jr-field jr-span jr-slots" aria-live="polite">
          <span>Available times (Eastern)</span>
          {slotState === "idle" && (
            <p className="jr-slot-note">Choose a service and a date to see open times.</p>
          )}
          {slotState === "need-address" && (
            <p className="jr-slot-note">Enter the property address first so we can check travel time.</p>
          )}
          {slotState === "loading" && <p className="jr-slot-note">Looking up available times…</p>}
          {slotState === "empty" && (
            <p className="jr-slot-note">No times that day, try another date. You can still send a date request below and we&apos;ll confirm the time with you.</p>
          )}
          {slotState === "error" && (
            <p className="jr-slot-note">We couldn&apos;t load available times just now. You can still send a date request and we&apos;ll confirm the time with you.</p>
          )}
          {slotState === "ready" && (
            <>
              <div className="jr-chips">
                {slots.map((s) => {
                  const on = pickedSlot?.starts_at === s.starts_at;
                  return (
                    <button
                      type="button"
                      key={s.starts_at}
                      className={`jr-chip${on ? " on" : ""}`}
                      aria-pressed={on}
                      onClick={() => setPickedSlot(on ? null : s)}
                    >
                      {formatEasternTime(s.starts_at)}
                    </button>
                  );
                })}
              </div>
              <p className="jr-slot-note">
                {pickedSlot
                  ? `Selected ${formatEasternTime(pickedSlot.starts_at)} Eastern. This time is held as a request until it's confirmed, unless auto-confirm is on.`
                  : "Pick a time, or leave it blank to send a date request only."}
              </p>
            </>
          )}
        </div>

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
          {fieldErrors.plans && <p className="jr-field-error">{fieldErrors.plans}</p>}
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
          {pending ? submitting : submitLabel}
        </button>
        <p>Your details go straight to {contactName} and are never shared.</p>
      </div>
    </form>
  );
}
