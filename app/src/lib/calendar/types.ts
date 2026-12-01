export type AppointmentStatus = "requested" | "scheduled" | "completed" | "cancelled";
export type AppointmentSource = "admin" | "intake" | "booking" | "google";

export interface Appointment {
  id: string;
  title: string;
  service_name: string | null;
  service_id: string | null;
  customer_id: string | null;
  project_id: string | null;
  starts_at: string;
  ends_at: string;
  all_day: boolean;
  address: string | null;
  notes: string | null;
  status: AppointmentStatus;
  source: AppointmentSource;
  google_event_id: string | null;
  google_html_link: string | null;
  sync_state: "pending" | "synced" | "error" | "local_only";
  sync_error: string | null;
  synced_at: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
  customer?: { full_name: string; email: string; phone: string | null } | null;
}

export interface CalendarSyncSummary {
  trigger: string;
  mode: "google" | "ics" | "off";
  pushed: number;
  imported: number;
  updated_from_calendar: number;
  cancelled_from_calendar: number;
  errors: string[];
  ran_at: string;
}

export const TEMP_BADGE_TEXT =
  "TEMP – using New England Home Finders calendar; will switch to Javier's own Google account";
