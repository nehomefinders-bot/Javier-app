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
