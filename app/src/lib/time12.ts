/**
 * 12-hour clock helpers. Stored values stay 24-hour "HH:MM"; only the UI converts.
 */

export type Period = "AM" | "PM";

export interface Parts12 {
  /** 1–12 */
  hour: number;
  /** 0–59 */
  minute: number;
  period: Period;
}

const HM24 = /^([01]?\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/;

/** "HH:MM" (24h) -> 12h parts. Returns null for anything that is not a valid clock time. */
export function to12h(value: string | null | undefined): Parts12 | null {
  if (!value) return null;
  const m = HM24.exec(value.trim());
  if (!m) return null;
  const h24 = Number(m[1]);
  const minute = Number(m[2]);
  const period: Period = h24 < 12 ? "AM" : "PM";
  const hour = h24 % 12 === 0 ? 12 : h24 % 12;
  return { hour, minute, period };
}

/** 12h parts -> "HH:MM" (24h, zero-padded). Returns null if the parts are out of range. */
export function from12h(hour: number, minute: number, period: Period): string | null {
  if (!Number.isInteger(hour) || hour < 1 || hour > 12) return null;
  if (!Number.isInteger(minute) || minute < 0 || minute > 59) return null;
  if (period !== "AM" && period !== "PM") return null;
  let h24 = hour % 12;
  if (period === "PM") h24 += 12;
  return `${String(h24).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

/** "09:00" -> "9:00 AM", "17:30" -> "5:30 PM". Invalid input is returned unchanged. */
export function formatHm12(value: string | null | undefined): string {
  const p = to12h(value);
  if (!p) return value ?? "";
  return `${p.hour}:${String(p.minute).padStart(2, "0")} ${p.period}`;
}

/** Minute choices for a picker: every `step` minutes, plus `current` if it is off-step. */
export function minuteOptions(step: number, current?: number | null): number[] {
  const s = Number.isFinite(step) && step >= 1 && step <= 30 ? Math.round(step) : 5;
  const out: number[] = [];
  for (let m = 0; m < 60; m += s) out.push(m);
  if (current != null && current >= 0 && current < 60 && !out.includes(current)) {
    out.push(current);
    out.sort((a, b) => a - b);
  }
  return out;
}

/**
 * Display an instant as "h:mm AM/PM" in the business timezone.
 * Normalizes the narrow no-break space some ICU versions put before AM/PM.
 */
export function formatTime12(iso: string | Date, timeZone = "America/New_York"): string {
  const d = typeof iso === "string" ? new Date(iso) : iso;
  const s = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(d);
  return s.replace(/[\u202f\u00a0]/g, " ");
}
