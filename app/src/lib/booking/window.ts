/** Inclusive public booking window in a timezone (default Eastern). Admin tools do not use this. */

export const DEFAULT_BOOKING_WINDOW_DAYS = 60;

export function ymdInZone(date: Date, timeZone = "America/New_York"): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const y = parts.find((p) => p.type === "year")?.value;
  const m = parts.find((p) => p.type === "month")?.value;
  const d = parts.find((p) => p.type === "day")?.value;
  return `${y}-${m}-${d}`;
}

/** Add (or subtract) whole days to a YYYY-MM-DD calendar date. */
export function addYmd(ymd: string, days: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d + days));
  return utc.toISOString().slice(0, 10);
}

export function bookingWindow(days = DEFAULT_BOOKING_WINDOW_DAYS, now = new Date(), timeZone = "America/New_York"): { min: string; max: string; days: number } {
  const n = Math.min(Math.max(Math.trunc(days) || DEFAULT_BOOKING_WINDOW_DAYS, 1), 365);
  const min = ymdInZone(now, timeZone);
  return { min, max: addYmd(min, n - 1), days: n };
}

export function dateInBookingWindow(ymd: string, days = DEFAULT_BOOKING_WINDOW_DAYS, now = new Date(), timeZone = "America/New_York"): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return false;
  const { min, max } = bookingWindow(days, now, timeZone);
  return ymd >= min && ymd <= max;
}

export function bookingWindowMessage(days: number, max: string): string {
  return `Please choose a date on or before ${max} (bookings are open ${days} day${days === 1 ? "" : "s"} ahead).`;
}
