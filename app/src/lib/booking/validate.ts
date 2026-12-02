/**
 * Pure helpers for public slot booking (P1). Safe to unit-test without a database.
 */

export const SLOT_TAKEN_MESSAGE = "That time was just taken, please pick another.";
export const SLOT_UNAVAILABLE_MESSAGE = "That time is no longer available, please pick another.";

export type SlotRevalidation = "ok" | "taken" | "unavailable";

export function slotRevalidation(opts: { allowed: boolean; reasons?: string[] | null }): SlotRevalidation {
  if (opts.allowed) return "ok";
  const reasons = opts.reasons ?? [];
  if (reasons.includes("conflict")) return "taken";
  return "unavailable";
}

export function slotRevalidationMessage(result: SlotRevalidation): string | null {
  if (result === "ok") return null;
  return result === "taken" ? SLOT_TAKEN_MESSAGE : SLOT_UNAVAILABLE_MESSAGE;
}

export function isOverlapError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const e = error as { status?: number; code?: string; message?: string; hint?: string };
  const text = `${e.code ?? ""} ${e.message ?? ""} ${e.hint ?? ""}`;
  return e.status === 409 || e.code === "23P01" || text.includes("APPOINTMENT_OVERLAP") || /overlaps another appointment/i.test(text);
}

export function isoPair(startsAt: string, endsAt: string): { starts: Date; ends: Date } | null {
  const starts = new Date(startsAt);
  const ends = new Date(endsAt);
  if (Number.isNaN(starts.getTime()) || Number.isNaN(ends.getTime()) || ends <= starts) return null;
  return { starts, ends };
}
