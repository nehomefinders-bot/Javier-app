import { formatTime12 } from "@/lib/time12";
import { escapeHtml } from "./escape";

export const BUSINESS_NAME = "Javier Rosa Photography";

export type BookingEmailKind = "customer_confirmation" | "admin_notice";

export interface BookingEmailInput {
  customerName: string;
  customerEmail: string;
  customerPhone?: string | null;
  serviceName: string;
  whenLabel: string; // already formatted, user-derived dates go through here
  address?: string | null;
  notes?: string | null;
  autoConfirmed: boolean;
  adminUrl?: string | null;
  replyTo?: string | null;
}

export function formatEastern(iso: string, allDay = false): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  if (allDay) {
    return new Intl.DateTimeFormat("en-US", {
      timeZone: "America/New_York",
      weekday: "long",
      month: "long",
      day: "numeric",
      year: "numeric",
    }).format(d);
  }
  const day = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  }).format(d);
  const zone = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", timeZoneName: "short" })
    .formatToParts(d)
    .find((p) => p.type === "timeZoneName")?.value;
  return `${day} at ${formatTime12(d)} ${zone ?? "ET"}`;
}

export function customerEmail(input: BookingEmailInput): { subject: string; html: string; text: string } {
  const name = escapeHtml(input.customerName);
  const service = escapeHtml(input.serviceName);
  const when = escapeHtml(input.whenLabel);
  const address = input.address ? escapeHtml(input.address) : null;
  const confirmed = input.autoConfirmed;
  const subject = confirmed
    ? `Your booking with ${BUSINESS_NAME} is confirmed`
    : `We received your request – ${BUSINESS_NAME}`;
  const headline = confirmed ? "Your booking is confirmed" : "We received your request";
  const next = confirmed
    ? "You're all set. We'll be in touch if anything changes, and you can reply to this email with questions."
    : "This is not a final confirmation yet. We'll review the request and email you to confirm the time.";

  const text = [
    `Hello ${input.customerName},`,
    "",
    confirmed ? "Your booking with Javier Rosa Photography is confirmed." : "We've received your booking request at Javier Rosa Photography.",
    "",
    `Service: ${input.serviceName}`,
    `When: ${input.whenLabel}`,
    input.address ? `Where: ${input.address}` : null,
    "",
    next,
    "",
    "Javier Rosa Photography",
    input.replyTo ? `Reply to: ${input.replyTo}` : null,
  ]
    .filter((l) => l !== null)
    .join("\n");

  const html = `<!DOCTYPE html><html><body style="font-family:Georgia,serif;color:#1f1c18;line-height:1.5">
<p>Hello ${name},</p>
<p><strong>${headline}.</strong></p>
<p>
  Service: ${service}<br/>
  When: ${when}
  ${address ? `<br/>Where: ${address}` : ""}
</p>
<p>${escapeHtml(next)}</p>
<p>Javier Rosa Photography</p>
</body></html>`;

  return { subject, html, text };
}

export function adminEmail(input: BookingEmailInput): { subject: string; html: string; text: string } {
  const kind = input.autoConfirmed ? "New confirmed booking" : "New booking request";
  const subject = `${kind}: ${input.customerName} – ${input.serviceName}`;
  const text = [
    kind + " on the public booking form.",
    "",
    `Name: ${input.customerName}`,
    `Email: ${input.customerEmail}`,
    input.customerPhone ? `Phone: ${input.customerPhone}` : null,
    `Service: ${input.serviceName}`,
    `When: ${input.whenLabel}`,
    input.address ? `Address: ${input.address}` : null,
    input.notes ? `Notes: ${input.notes}` : null,
    input.adminUrl ? `Open in dashboard: ${input.adminUrl}` : null,
  ]
    .filter((l) => l !== null)
    .join("\n");

  const html = `<!DOCTYPE html><html><body style="font-family:Georgia,serif;color:#1f1c18;line-height:1.5">
<p><strong>${escapeHtml(kind)}</strong> from the public booking form.</p>
<p>
  Name: ${escapeHtml(input.customerName)}<br/>
  Email: ${escapeHtml(input.customerEmail)}
  ${input.customerPhone ? `<br/>Phone: ${escapeHtml(input.customerPhone)}` : ""}<br/>
  Service: ${escapeHtml(input.serviceName)}<br/>
  When: ${escapeHtml(input.whenLabel)}
  ${input.address ? `<br/>Address: ${escapeHtml(input.address)}` : ""}
</p>
${input.notes ? `<p>Notes:</p><p>${escapeHtml(input.notes).replace(/\n/g, "<br/>")}</p>` : ""}
${input.adminUrl ? `<p><a href="${escapeHtml(input.adminUrl)}">Open in the appointments dashboard</a></p>` : ""}
</body></html>`;

  return { subject, html, text };
}
