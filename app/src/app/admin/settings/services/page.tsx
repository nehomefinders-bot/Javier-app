import { AppShell } from "@/components/AppShell";
import { ConfirmSubmit } from "@/components/ConfirmSubmit";
import { requireAdmin } from "@/lib/auth";
import { formatDuration, type AddonRule, type ServiceRule } from "@/lib/job-time";
import { createClient } from "@/lib/supabase/server";
import { SettingsTabs } from "../SettingsTabs";
import { TimeCalculator } from "./TimeCalculator";
import { deleteAddon, deleteService, saveAddon, saveService } from "./actions";
import "./services.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Services & job times – Javier Rosa Photography" };

type Service = ServiceRule & { active: boolean; sort_order: number };
type Addon = AddonRule & { active: boolean; sort_order: number };

const CATEGORIES = [
  ["wedding", "Wedding"],
  ["real_estate", "Real estate"],
  ["portrait", "Portrait"],
  ["event", "Event"],
  ["commercial", "Commercial"],
  ["other", "Other"],
] as const;
const catLabel = (c: string | null) => (c ? CATEGORIES.find(([k]) => k === c)?.[1] ?? c : "All services");
const dollars = (cents: number) => (cents ? (cents / 100).toFixed(2) : "");

const SAVED: Record<string, string> = {
  service: "Service saved.",
  addon: "Add-on saved.",
  deleted: "Deleted.",
};

function ServiceFields({ s }: { s?: Service }) {
  return (
    <div className="sv-fields">
      <label className="span-2">
        Service name
        <input name="name" defaultValue={s?.name ?? ""} required maxLength={120} placeholder="e.g. Real Estate Photography" />
      </label>
      <label>
        Category
        <select name="category" defaultValue={s?.category ?? "real_estate"}>
          {CATEGORIES.map(([v, l]) => (
            <option key={v} value={v}>{l}</option>
          ))}
        </select>
      </label>
      <label className="span-3">
        Description (shown to clients)
        <input name="description" defaultValue={s?.description ?? ""} maxLength={300} />
      </label>
      <label>
        Base time (minutes)
        <input name="base_minutes" type="number" min={0} step={5} defaultValue={s?.base_minutes ?? 60} required />
      </label>
      <label>
        Prep buffer (minutes)
        <input name="prep_buffer_minutes" type="number" min={0} step={5} defaultValue={s?.prep_buffer_minutes ?? 0} />
      </label>
      <label>
        Base price ($)
        <input name="base_price_cents" inputMode="decimal" defaultValue={dollars(s?.base_price_cents ?? 0)} placeholder="Leave 0 if not set" />
      </label>
      <label>
        Currency
        <select name="currency" defaultValue={(s?.currency ?? "usd").toLowerCase()}>
          <option value="usd">USD</option>
        </select>
      </label>
      <label>
        Order in list
        <input name="sort_order" type="number" min={0} defaultValue={s?.sort_order ?? 0} />
      </label>

      <fieldset className="sv-prop span-3">
        <legend>
          <label className="sv-check">
            <input type="checkbox" name="uses_property_details" defaultChecked={s?.uses_property_details ?? false} />
            Ask for property size (sq ft, bedrooms, bathrooms) and add time for it
          </label>
        </legend>
        <div className="sv-fields">
          <label>
            Sq ft included in base time
            <input name="sqft_included" type="number" min={0} step={100} defaultValue={s?.sqft_included ?? 1500} />
          </label>
          <label>
            + minutes per extra 1,000 sq ft
            <input name="minutes_per_extra_1000_sqft" type="number" min={0} defaultValue={s?.minutes_per_extra_1000_sqft ?? 15} />
          </label>
          <label>
            + minutes per bedroom
            <input name="minutes_per_bedroom" type="number" min={0} defaultValue={s?.minutes_per_bedroom ?? 5} />
          </label>
          <label>
            + minutes per bathroom
            <input name="minutes_per_bathroom" type="number" min={0} defaultValue={s?.minutes_per_bathroom ?? 5} />
          </label>
        </div>
      </fieldset>

      <label className="sv-check span-3">
        <input type="checkbox" name="active" defaultChecked={s?.active ?? true} />
        Active — show on the booking form and in the services API. Uncheck to deactivate; existing projects are unchanged.
      </label>
    </div>
  );
}

export default async function ServicesPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; error?: string }>;
}) {
  const session = await requireAdmin();
  const { saved, error } = await searchParams;
  const supabase = await createClient();
  const [{ data: services }, { data: addons }] = await Promise.all([
    supabase.from("services").select("*").order("sort_order").order("name").returns<Service[]>(),
    supabase.from("service_addons").select("*").order("sort_order").order("name").returns<Addon[]>(),
  ]);

  return (
    <AppShell active="settings" email={session.email}>
      <div className="hero">
        <div>
          <h1>Services &amp; job times</h1>
          <p>
            What you offer, how long each job takes, the prep buffer used for booking slots, and the catalog price
            read by invoices. Times already in the catalog are editable starting points. Prices left at $0 have not
            been set yet — fill in the real amounts here; do not invent a final price.{" "}
            <a href="/admin/settings/scheduling">Scheduling settings</a> control hours, days off, and travel radius.
          </p>
        </div>
      </div>
      <SettingsTabs active="services" />

      {error && <p className="alert alert-error">{error}</p>}
      {saved && SAVED[saved] && <p className="alert alert-ok">{SAVED[saved]}</p>}

      <div className="sv-layout">
        <div className="stack">
          <h2 className="sv-h">Services</h2>
          {(services ?? []).map((s) => (
            <details key={s.id} id={`s-${s.id}`} className="card sv-card">
              <summary>
                <span>
                  <strong>{s.name}</strong>
                  <span className="muted"> · {catLabel(s.category)}</span>
                </span>
                <span className="sv-sum">
                  {formatDuration(s.base_minutes)} base
                  {(s.prep_buffer_minutes ?? 0) ? ` + ${s.prep_buffer_minutes} prep` : ""}
                  {s.uses_property_details ? " + size" : ""}
                  {s.base_price_cents ? ` · $${(s.base_price_cents / 100).toFixed(2)}` : " · price not set"}
                  {s.active ? "" : <span className="badge draft">inactive</span>}
                  <span className="sv-edit">Edit</span>
                </span>
              </summary>
              <form action={saveService.bind(null, s.id)} className="sv-form">
                <ServiceFields s={s} />
                <div className="sv-actions">
                  <button type="submit">Save service</button>
                </div>
              </form>
              <form action={deleteService.bind(null, s.id)} className="sv-delete">
                <ConfirmSubmit message={`Delete "${s.name}"? Existing projects keep their details.`} className="link-danger">
                  Delete service
                </ConfirmSubmit>
              </form>
            </details>
          ))}

          <details id="new-service" className="card sv-card sv-new">
            <summary>
              <strong>+ Add a service</strong>
            </summary>
            <form action={saveService.bind(null, null)} className="sv-form">
              <ServiceFields />
              <div className="sv-actions">
                <button type="submit">Add service</button>
              </div>
            </form>
          </details>

          <h2 className="sv-h" id="addons">Add-ons</h2>
          <div className="card sv-addons">
            <div className="sv-addon sv-addon-head">
              <span>Name</span>
              <span>Offered with</span>
              <span>+ Minutes</span>
              <span>Price ($)</span>
              <span>Show</span>
              <span />
            </div>
            {(addons ?? []).map((a) => (
              <div key={a.id} className="sv-addon-row">
                <form action={saveAddon.bind(null, a.id)} className="sv-addon">
                  <input name="name" defaultValue={a.name} required maxLength={120} aria-label="Add-on name" />
                  <select name="category" defaultValue={a.category ?? "all"} aria-label="Offered with">
                    <option value="all">All services</option>
                    {CATEGORIES.map(([v, l]) => (
                      <option key={v} value={v}>{l}</option>
                    ))}
                  </select>
                  <input name="minutes" type="number" min={0} defaultValue={a.minutes} aria-label="Minutes" />
                  <input name="price_cents" inputMode="decimal" defaultValue={dollars(a.price_cents)} placeholder="0.00" aria-label="Price" />
                  <input type="checkbox" name="active" defaultChecked={a.active} aria-label="Show on form" />
                  <input type="hidden" name="description" defaultValue={a.description ?? ""} />
                  <input type="hidden" name="sort_order" defaultValue={a.sort_order} />
                  <button type="submit" className="secondary">Save</button>
                </form>
                <form action={deleteAddon.bind(null, a.id)}>
                  <ConfirmSubmit message={`Delete add-on "${a.name}"?`} className="link-danger">
                    ✕
                  </ConfirmSubmit>
                </form>
              </div>
            ))}
            <form action={saveAddon.bind(null, null)} className="sv-addon sv-addon-new">
              <input name="name" required maxLength={120} placeholder="New add-on, e.g. Detail shots" aria-label="New add-on name" />
              <select name="category" defaultValue="real_estate" aria-label="Offered with">
                <option value="all">All services</option>
                {CATEGORIES.map(([v, l]) => (
                  <option key={v} value={v}>{l}</option>
                ))}
              </select>
              <input name="minutes" type="number" min={0} defaultValue={15} aria-label="Minutes" />
              <input name="price_cents" inputMode="decimal" placeholder="0.00" aria-label="Price" />
              <input type="checkbox" name="active" defaultChecked aria-label="Show on form" />
              <input type="hidden" name="sort_order" defaultValue={(addons?.length ?? 0) + 1} />
              <button type="submit">Add</button>
            </form>
          </div>
        </div>

        <aside>
          <TimeCalculator
            services={(services ?? []).filter((s) => s.active)}
            addons={(addons ?? []).filter((a) => a.active)}
          />
        </aside>
      </div>
    </AppShell>
  );
}
