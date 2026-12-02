import type { BookingEmailKind } from "./templates";

export type EmailAttemptStatus = "sent" | "failed" | "skipped_no_key";

export interface EmailAttempt {
  kind: BookingEmailKind;
  status: EmailAttemptStatus;
  error?: string;
}

export function summarizeEmailStatus(attempts: EmailAttempt[]): "sent" | "partial" | "failed" | "skipped_no_key" {
  if (!attempts.length) return "skipped_no_key";
  if (attempts.every((a) => a.status === "sent")) return "sent";
  if (attempts.every((a) => a.status === "skipped_no_key")) return "skipped_no_key";
  if (attempts.some((a) => a.status === "sent") && attempts.some((a) => a.status !== "sent")) return "partial";
  return "failed";
}

export function emailStatusLabel(status?: string | null): string | null {
  const s = (status ?? "").trim().toLowerCase();
  if (!s) return null;
  if (s === "sent") return "Email sent";
  if (s === "partial") return "Email partially sent";
  if (s === "skipped_no_key") return "Email not sent (no key)";
  if (s === "failed") return "Email not sent: sending domain not verified yet";
  return s;
}

/** Visible line on the appointment list/panel, including public bookings with no stored status. */
export function appointmentEmailNotice(a: { email_status?: string | null; source?: string | null }): string | null {
  const labeled = emailStatusLabel(a.email_status);
  if (labeled) return labeled;
  if (a.source === "booking" || a.source === "intake") return "Email not sent";
  return null;
}

export function normalizeEmailStatus(status?: string | null): string | null {
  const s = (status ?? "").trim().toLowerCase();
  return s || null;
}

/** Failed or skipped (including skipped_no_key) — show the delivery warning. */
export function isFailedOrSkippedEmail(status?: string | null): boolean {
  const s = normalizeEmailStatus(status);
  return s === "failed" || s === "skipped_no_key";
}

/**
 * Show the Resend email control on the appointment list and side panel.
 * Covers stored failed/skipped/partial/sent statuses and any public booking
 * or inquiry-form appointment (including requested bookings whose mail was attempted).
 */
export function showResendEmailButton(a: { email_status?: string | null; source?: string | null }): boolean {
  const s = normalizeEmailStatus(a.email_status);
  if (s === "failed" || s === "skipped_no_key" || s === "partial" || s === "sent") return true;
  return a.source === "booking" || a.source === "intake";
}
