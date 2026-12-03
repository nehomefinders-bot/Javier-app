export type TripMode = "auto" | "live" | "address" | "manual";
export type TripSource = "manual" | "live" | "address" | "calendar" | "appointment" | "webhook";

export interface Trip {
  id: string;
  trip_date: string; // YYYY-MM-DD
  miles: number;
  from_address: string | null;
  to_address: string | null;
  purpose: string;
  notes: string | null;
  mode: TripMode;
  source: TripSource;
  source_ref: string | null;
  appointment_title: string | null;
  appointment_start: string | null;
  distance_provider: string | null;
  needs_review: boolean;
  review_reason: string | null;
  is_demo?: boolean;
  edited: boolean;
  created_at: string;
  updated_at: string;
}

export interface MileageSettings {
  home_address: string | null;
  starting_odometer: number | null;
  odometer_year: number | null;
  rate_per_mile: number;
  rate_label: string;
  timezone: string;
  calendar_ics_url: string | null;
  auto_log: boolean;
  lookback_days: number;
  last_synced_at: string | null;
  last_sync_summary: SyncSummary | null;
}

/** What the browser is allowed to see (the calendar feed URL is a secret). */
export type PublicSettings = Omit<MileageSettings, "calendar_ics_url"> & {
  calendar_connected: boolean;
  calendar_hint: string | null;
  maps_provider: "google" | "openstreetmap";
};

export interface SyncSummary {
  ran_at: string;
  sources: string[];
  appointments_found: number;
  created: number;
  updated: number;
  skipped_edited: number;
  needs_review: number;
  errors: string[];
}

/** One completed appointment, from any source, that may need a trip. */
export interface CompletedAppointment {
  source: "calendar" | "appointment" | "webhook";
  ref: string;
  title: string;
  address: string;
  starts_at: string; // ISO
  ends_at: string; // ISO
}

export const PURPOSE_OPTIONS = [
  "Photo shoot",
  "Real estate shoot",
  "Wedding",
  "Family session",
  "Client meeting",
  "Scouting",
  "Equipment / supplies",
  "Other",
] as const;

/** Handoff 6 shape for Aileen's Business Activity Overview. */
export interface MonthlyMileage {
  month: string; // "2026-11"
  miles: number;
}

/**
 * IRS standard mileage rates for business use ($/mile), newest first.
 * Source: https://www.irs.gov/tax-professionals/standard-mileage-rates
 * 2026 has two rates: 72.5¢ Jan 1 – Jun 30 (IR-2025-128) and 76¢ Jul 1 – Dec 31 (IR-2026-29).
 */
export const IRS_BUSINESS_RATES: { from: string; rate: number; source: string }[] = [
  { from: "2026-07-01", rate: 0.76, source: "IR-2026-29" },
  { from: "2026-01-01", rate: 0.725, source: "IR-2025-128" },
  { from: "2025-01-01", rate: 0.7, source: "IR-2024-312" },
  { from: "2024-01-01", rate: 0.67, source: "IR-2023-239" },
];

/** Label that means "use the IRS table by trip date" instead of one fixed rate. */
export const IRS_STANDARD = "IRS standard";

export function irsRateFor(date: string) {
  return (IRS_BUSINESS_RATES.find((r) => date >= r.from) ?? IRS_BUSINESS_RATES[IRS_BUSINESS_RATES.length - 1]).rate;
}

/** Deduction rate for a trip date: the IRS table by default, or the custom fixed rate. */
export function rateFor(date: string, s: { rate_label: string; rate_per_mile: number }) {
  return s.rate_label === IRS_STANDARD ? irsRateFor(date) : s.rate_per_mile;
}
