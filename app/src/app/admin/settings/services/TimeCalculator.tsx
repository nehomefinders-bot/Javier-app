"use client";

import { useState } from "react";
import { addonsFor, estimateJob, formatDuration, type AddonRule, type ServiceRule } from "@/lib/job-time";

/** Try the time rules: same calculation the intake form uses. */
export function TimeCalculator({ services, addons }: { services: ServiceRule[]; addons: AddonRule[] }) {
  const [serviceId, setServiceId] = useState(services[0]?.id ?? "");
  const [sqft, setSqft] = useState("2200");
  const [beds, setBeds] = useState("3");
  const [baths, setBaths] = useState("2");
  const [chosen, setChosen] = useState<string[]>([]);

  const service = services.find((s) => s.id === serviceId);
  if (!service) return <div className="card"><p className="muted">Add a visible service to test the calculator.</p></div>;
  const usable = addonsFor(service, addons);
  const est = estimateJob(
    service,
    { sqft: Number(sqft) || null, bedrooms: Number(beds) || null, bathrooms: Number(baths) || null },
    usable.filter((a) => chosen.includes(a.id)),
  );

  return (
    <div className="card stack sv-calc">
      <h2 className="sv-h" style={{ margin: 0 }}>Test the calculator</h2>
      <label>
        Service
        <select value={serviceId} onChange={(e) => { setServiceId(e.target.value); setChosen([]); }}>
          {services.map((s) => (
            <option key={s.id} value={s.id}>{s.name}</option>
          ))}
        </select>
      </label>
      {service.uses_property_details && (
        <div className="sv-calc-row">
          <label>
            Sq ft
            <input inputMode="numeric" value={sqft} onChange={(e) => setSqft(e.target.value.replace(/[^\d]/g, ""))} />
          </label>
          <label>
            Beds
            <input inputMode="numeric" value={beds} onChange={(e) => setBeds(e.target.value.replace(/[^\d]/g, ""))} />
          </label>
          <label>
            Baths
            <input inputMode="decimal" value={baths} onChange={(e) => setBaths(e.target.value.replace(/[^\d.]/g, ""))} />
          </label>
        </div>
      )}
      {usable.map((a) => (
        <label key={a.id} className="sv-check">
          <input
            type="checkbox"
            checked={chosen.includes(a.id)}
            onChange={(e) => setChosen(e.target.checked ? [...chosen, a.id] : chosen.filter((x) => x !== a.id))}
          />
          {a.name} (+{a.minutes} min)
        </label>
      ))}
      <div className="sv-calc-out">
        <span className="muted">Estimated time on site</span>
        <strong>{formatDuration(est.minutes)}</strong>
        <ul>
          {est.lines.map((l) => (
            <li key={l.label}>
              <span>{l.label}</span>
              <span>{l.minutes} min</span>
            </li>
          ))}
          {est.minutes !== est.rawMinutes && (
            <li className="muted">
              <span>Rounded up to 15 min</span>
              <span />
            </li>
          )}
        </ul>
      </div>
      <p className="muted" style={{ fontSize: 12 }}>Saved changes on the left show here after saving.</p>
    </div>
  );
}
