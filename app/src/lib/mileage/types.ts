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
