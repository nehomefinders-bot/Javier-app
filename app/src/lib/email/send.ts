import "server-only";
import { Resend } from "resend";
import { createAdminClient } from "@/lib/supabase/admin";
import { type BookingEmailInput, adminEmail, customerEmail, formatEastern, type BookingEmailKind } from "./templates";
import { summarizeEmailStatus, type EmailAttempt, type EmailAttemptStatus } from "./send-status";

export const DEFAULT_FROM = "Javier Rosa Photography <onboarding@resend.dev>";
export type { EmailAttempt, EmailAttemptStatus } from "./send-status";
export { summarizeEmailStatus } from "./send-status";

export type EmailTransport = (msg: {
  from: string;
  to: string;
  replyTo?: string;
  subject: string;
  html: string;
  text: string;
}) => Promise<void>;

export function emailFromAddress(): string {
  return process.env.EMAIL_FROM?.trim() || DEFAULT_FROM;
}

export function resendConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY?.trim());
}

export function publicSiteUrl(): string {
  const explicit = process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/$/, "");
  if (explicit) return explicit;
  const prod = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim().replace(/\/$/, "");
  if (prod) return prod.startsWith("http") ? prod : `https://${prod}`;
  return "https://javier-dashboard-preview.vercel.app";
}

function defaultTransport(): EmailTransport {
  return async (msg) => {
    const key = process.env.RESEND_API_KEY?.trim();
    if (!key) throw new Error("RESEND_API_KEY is not set");
    const resend = new Resend(key);
    const { error } = await resend.emails.send({
      from: msg.from,
      to: msg.to,
      replyTo: msg.replyTo,
      subject: msg.subject,
      html: msg.html,
      text: msg.text,
    });
    if (error) throw new Error(error.message);
  };
}

async function logAttempt(row: {
  kind: BookingEmailKind;
  to_email: string;
  appointment_id?: string | null;
  submission_id?: string | null;
  status: EmailAttemptStatus;
  error?: string | null;
}) {
  const db = createAdminClient();
  const { error } = await db.from("email_log").insert({
    kind: row.kind,
    to_email: row.to_email,
    appointment_id: row.appointment_id ?? null,
    submission_id: row.submission_id ?? null,
    status: row.status,
    error: row.error ?? null,
    provider: "resend",
  });
  if (error) console.warn("email_log write failed", error.message);
}

async function deliverOne(
  kind: BookingEmailKind,
  to: string,
  content: { subject: string; html: string; text: string },
  opts: {
    from: string;
    replyTo?: string;
    appointmentId?: string | null;
    submissionId?: string | null;
    transport: EmailTransport;
    configured: boolean;
  },
): Promise<EmailAttempt> {
  if (!to?.trim()) {
    const attempt: EmailAttempt = { kind, status: "skipped_no_key" };
    await logAttempt({
      kind,
      to_email: "(none)",
      appointment_id: opts.appointmentId,
      submission_id: opts.submissionId,
      status: "skipped_no_key",
      error: "No recipient address",
    });
    return attempt;
  }
  if (!opts.configured) {
    const attempt: EmailAttempt = { kind, status: "skipped_no_key" };
    await logAttempt({
      kind,
      to_email: to,
      appointment_id: opts.appointmentId,
      submission_id: opts.submissionId,
      status: "skipped_no_key",
    });
    return attempt;
  }
  try {
    await opts.transport({
      from: opts.from,
      to,
      replyTo: opts.replyTo,
      subject: content.subject,
      html: content.html,
      text: content.text,
    });
    const attempt: EmailAttempt = { kind, status: "sent" };
    await logAttempt({
      kind,
      to_email: to,
      appointment_id: opts.appointmentId,
      submission_id: opts.submissionId,
      status: "sent",
    });
    return attempt;
  } catch (e) {
    const message = e instanceof Error ? e.message : "Email send failed";
    console.error("booking email failed", kind, message);
    const attempt: EmailAttempt = { kind, status: "failed", error: message };
    await logAttempt({
      kind,
      to_email: to,
      appointment_id: opts.appointmentId,
      submission_id: opts.submissionId,
      status: "failed",
      error: message,
    });
    return attempt;
  }
}

/**
 * Send customer + admin booking emails. Never throws — failures are logged
 * and returned so the booking can still succeed.
 */
export async function sendBookingEmails(
  input: BookingEmailInput & {
    adminEmailTo: string;
    appointmentId?: string | null;
    submissionId?: string | null;
  },
  deps?: { transport?: EmailTransport; configured?: boolean; from?: string },
): Promise<{ attempts: EmailAttempt[]; status: ReturnType<typeof summarizeEmailStatus>; customerEmailed: boolean }> {
  const configured = deps?.configured ?? resendConfigured();
  const transport = deps?.transport ?? defaultTransport();
  const from = deps?.from ?? emailFromAddress();
  const replyTo = input.replyTo ?? input.adminEmailTo;
  const payload: BookingEmailInput = { ...input, replyTo };

  const attempts = [
    ...(input.customerEmail?.trim()
      ? [await deliverOne("customer_confirmation", input.customerEmail, customerEmail(payload), {
          from,
          replyTo,
          appointmentId: input.appointmentId,
          submissionId: input.submissionId,
          transport,
          configured,
        })]
      : []),
    await deliverOne("admin_notice", input.adminEmailTo, adminEmail(payload), {
      from,
      replyTo,
      appointmentId: input.appointmentId,
      submissionId: input.submissionId,
      transport,
      configured,
    }),
  ];
  return {
    attempts,
    status: summarizeEmailStatus(attempts),
    customerEmailed: attempts.some((a) => a.kind === "customer_confirmation" && a.status === "sent"),
  };
}

/** Admin-only retry of the booking emails for one appointment. Destinations stay the original customer and admin notification addresses. */
export async function resendAppointmentEmails(appointmentId: string) {
  const db = createAdminClient();
  const { data: appt, error } = await db
    .from("appointments")
    .select("id, title, service_name, starts_at, ends_at, all_day, address, notes, status, is_demo, customer:customers(full_name, email, phone)")
    .eq("id", appointmentId)
    .maybeSingle();
  if (error) throw error;
  if (!appt) throw new Error("Appointment not found");
  if (appt.is_demo) {
    return { status: "skipped_no_key" as const, customerEmailed: false };
  }
  const raw = appt.customer as { full_name?: string; email?: string | null; phone?: string | null } | { full_name?: string; email?: string | null; phone?: string | null }[] | null;
  const customer = Array.isArray(raw) ? raw[0] ?? null : raw;
  const settings = await import("@/lib/scheduling/settings").then((m) => m.getSchedulingSettings());
  const whenLabel = formatEastern(String(appt.starts_at), Boolean(appt.all_day));
  const mail = await sendBookingEmails({
    customerName: customer?.full_name || String(appt.title || "Client"),
    customerEmail: customer?.email || "",
    customerPhone: customer?.phone,
    serviceName: String(appt.service_name || appt.title || "Session"),
    whenLabel,
    address: (appt.address as string | null) ?? null,
    notes: (appt.notes as string | null) ?? null,
    autoConfirmed: appt.status === "scheduled",
    adminUrl: `${publicSiteUrl()}/admin/appointments`,
    replyTo: settings.notification_email,
    adminEmailTo: settings.notification_email,
    appointmentId,
  });
  await db.from("appointments").update({ email_status: mail.status }).eq("id", appointmentId);
  return mail;
}
