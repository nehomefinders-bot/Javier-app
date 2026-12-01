import "server-only";

/**
 * Which Google Calendar the app syncs with. ONE place to change:
 *
 *   GOOGLE_CALENDAR_ID            the calendar to read + write
 *                                 TEMP: a calendar in New England Home Finders'
 *                                 Google account (nehomefinders@gmail.com).
 *                                 Later: Javier's own calendar id. Config only.
 *   GOOGLE_SERVICE_ACCOUNT_JSON   the service account key (JSON) that the calendar
 *                                 is shared with ("Make changes to events"). Enables
 *                                 two-way sync.
 *   GOOGLE_CALENDAR_ICS_URL       optional read-only fallback: the calendar's
 *                                 "Secret address in iCal format".
 *   CALENDAR_ACCOUNT_LABEL        shown in the UI, e.g. "New England Home Finders"
 *   CALENDAR_TEMP                 "true" shows the TEMP badge (default true)
 *   CALENDAR_TIMEZONE             default America/New_York
 */

export type CalendarMode = "google" | "ics" | "off";

export interface ServiceAccount {
  client_email: string;
  private_key: string;
}

export interface CalendarConfig {
  mode: CalendarMode;
  calendarId: string | null;
  icsUrl: string | null;
  serviceAccount: ServiceAccount | null;
  accountLabel: string;
  temp: boolean;
  timezone: string;
  problems: string[];
}

function parseServiceAccount(raw: string | undefined, problems: string[]): ServiceAccount | null {
  if (!raw?.trim()) return null;
  try {
    const text = raw.trim().startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8");
    const j = JSON.parse(text) as Partial<ServiceAccount>;
    if (!j.client_email || !j.private_key) throw new Error("missing client_email/private_key");
    return { client_email: j.client_email, private_key: j.private_key.replace(/\\n/g, "\n") };
  } catch (e) {
    problems.push(`GOOGLE_SERVICE_ACCOUNT_JSON could not be read (${(e as Error).message})`);
    return null;
  }
}

export function getCalendarConfig(): CalendarConfig {
  const problems: string[] = [];
  const calendarId = process.env.GOOGLE_CALENDAR_ID?.trim() || null;
  const icsUrl = process.env.GOOGLE_CALENDAR_ICS_URL?.trim() || null;
  const serviceAccount = parseServiceAccount(process.env.GOOGLE_SERVICE_ACCOUNT_JSON, problems);
  if (serviceAccount && !calendarId) problems.push("GOOGLE_CALENDAR_ID is not set");
  const mode: CalendarMode = serviceAccount && calendarId ? "google" : icsUrl ? "ics" : "off";
  return {
    mode,
    calendarId,
    icsUrl,
    serviceAccount,
    accountLabel: process.env.CALENDAR_ACCOUNT_LABEL?.trim() || "New England Home Finders (nehomefinders@gmail.com)",
    temp: (process.env.CALENDAR_TEMP ?? "true").toLowerCase() !== "false",
    timezone: process.env.CALENDAR_TIMEZONE?.trim() || "America/New_York",
    problems,
  };
}

/** What the browser may see (never the key or the secret iCal address). */
export function publicCalendarConfig(c = getCalendarConfig()) {
  return {
    mode: c.mode,
    calendarId: c.mode === "google" ? c.calendarId : null,
    serviceAccountEmail: c.serviceAccount?.client_email ?? null,
    accountLabel: c.accountLabel,
    temp: c.temp,
    timezone: c.timezone,
    problems: c.problems,
  };
}
export type PublicCalendarConfig = ReturnType<typeof publicCalendarConfig>;
