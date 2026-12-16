/** Shared types for the Live Map (safe for server and browser). */

export type StopState = "completed" | "next" | "upcoming";

export interface MapStop {
  id: string;
  n: number;
  title: string;
  client: string | null;
  service: string | null;
  address: string;
  starts_at: string;
  ends_at: string;
  /** e.g. "Today · 10:00 AM" */
  when: string;
  day: string;
  time: string;
  lat: number | null;
  lng: number | null;
  state: StopState;
  is_demo: boolean;
  status: string;
}

export interface MapPosition {
  lat: number;
  lng: number;
  accuracy: number | null;
  recorded_at: string;
  is_demo: boolean;
  /** true when no ping exists and the built-in DEMO Fall River position is shown */
  fallback: boolean;
  ago: string;
}

export interface RouteLine {
  /** [lng, lat] pairs */
  coordinates: [number, number][];
  miles: number | null;
  minutes: number | null;
  source: "osrm" | "straight";
}

export interface LiveMapData {
  now: string;
  today: string;
  position: MapPosition;
  stops: MapStop[];
  next_id: string | null;
  route_to_next: RouteLine | null;
  day_route: [number, number][];
  unmapped: { id: string; title: string; address: string }[];
  location_table_ready: boolean;
}

/** Fall River, MA downtown — used only as a clearly labeled DEMO position. */
export const DEMO_FALL_RIVER = { lat: 41.7015, lng: -71.155 };
