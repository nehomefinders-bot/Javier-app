/**
 * Job-time calculator. Shared by the intake form (live estimate in the
 * browser) and the server (the saved estimate), so both always agree.
 * No server-only imports here.
 *
 *   time = base
 *        + extra sq ft above the included amount, per started 1,000 sq ft
 *        + minutes per bedroom + minutes per bathroom   (property services)
 *        + each chosen add-on
 *   then rounded UP to the next 15 minutes.
 */

export type ServiceCategory = "real_estate" | "portrait" | "event" | "commercial" | "other";

export interface ServiceRule {
  id: string;
  name: string;
  description: string | null;
  category: ServiceCategory;
  base_price_cents: number;
  base_minutes: number;
  uses_property_details: boolean;
  sqft_included: number;
  minutes_per_extra_1000_sqft: number;
  minutes_per_bedroom: number;
  minutes_per_bathroom: number;
}

export interface AddonRule {
  id: string;
  name: string;
  description: string | null;
  minutes: number;
  price_cents: number;
  category: ServiceCategory | null;
}

export interface PropertyInput {
  sqft?: number | null;
  bedrooms?: number | null;
  bathrooms?: number | null; // 2.5 counts as 3
}

export interface EstimateLine {
  label: string;
  minutes: number;
}

export interface Estimate {
  lines: EstimateLine[];
  rawMinutes: number;
  minutes: number; // rounded up to 15
  priceCents: number;
}

export const ROUND_TO = 15;

const clean = (n: number | null | undefined, max: number) =>
  typeof n === "number" && Number.isFinite(n) && n > 0 ? Math.min(n, max) : 0;

/** Add-ons that can be chosen with a service. */
export function addonsFor(service: Pick<ServiceRule, "category">, addons: AddonRule[]): AddonRule[] {
  return addons.filter((a) => a.category === null || a.category === service.category);
}

export function estimateJob(
  service: ServiceRule,
  property: PropertyInput,
  chosenAddons: AddonRule[],
): Estimate {
  const lines: EstimateLine[] = [{ label: service.name, minutes: service.base_minutes }];

  if (service.uses_property_details) {
    const sqft = clean(property.sqft, 100_000);
    const beds = Math.ceil(clean(property.bedrooms, 50));
    const baths = Math.ceil(clean(property.bathrooms, 50));

    const extraSqft = Math.max(0, sqft - service.sqft_included);
    if (extraSqft > 0 && service.minutes_per_extra_1000_sqft > 0) {
      const blocks = Math.ceil(extraSqft / 1000);
      lines.push({
        label: `${extraSqft.toLocaleString("en-US")} sq ft over ${service.sqft_included.toLocaleString("en-US")}`,
        minutes: blocks * service.minutes_per_extra_1000_sqft,
      });
    }
    if (beds > 0 && service.minutes_per_bedroom > 0) {
      lines.push({ label: `${beds} bedroom${beds === 1 ? "" : "s"}`, minutes: beds * service.minutes_per_bedroom });
    }
    if (baths > 0 && service.minutes_per_bathroom > 0) {
      lines.push({ label: `${baths} bathroom${baths === 1 ? "" : "s"}`, minutes: baths * service.minutes_per_bathroom });
    }
  }

  const allowed = new Set(addonsFor(service, chosenAddons).map((a) => a.id));
  for (const a of chosenAddons) {
    if (allowed.has(a.id) && a.minutes > 0) lines.push({ label: a.name, minutes: a.minutes });
  }

  const rawMinutes = lines.reduce((n, l) => n + l.minutes, 0);
  const minutes = Math.ceil(rawMinutes / ROUND_TO) * ROUND_TO;
  const priceCents =
    service.base_price_cents + chosenAddons.filter((a) => allowed.has(a.id)).reduce((n, a) => n + a.price_cents, 0);
  return { lines, rawMinutes, minutes, priceCents };
}

/** 135 -> "2 h 15 min", 60 -> "1 hour", 30 -> "30 min" */
export function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!h) return `${m} min`;
  if (!m) return h === 1 ? "1 hour" : `${h} hours`;
  return `${h} h ${m} min`;
}
