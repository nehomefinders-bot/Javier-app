import "server-only";
import { createSign } from "node:crypto";
import type { ServiceAccount } from "./config";

/**
 * Minimal Google Calendar REST client using a service account (no extra
 * packages). The calendar must be shared with the service account's email
 * with "Make changes to events". No attendees are ever added, so Google
 * never sends invitations.
 */

let cached: { token: string; exp: number; email: string } | null = null;

const b64url = (b: Buffer | string) => Buffer.from(b).toString("base64url");

async function accessToken(sa: ServiceAccount): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  if (cached && cached.email === sa.client_email && cached.exp - 60 > now) return cached.token;
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = b64url(
    JSON.stringify({
      iss: sa.client_email,
      scope: "https://www.googleapis.com/auth/calendar.events",
      aud: "https://oauth2.googleapis.com/token",
      iat: now,
      exp: now + 3600,
    }),
  );
  const signer = createSign("RSA-SHA256");
  signer.update(`${header}.${claims}`);
  const jwt = `${header}.${claims}.${b64url(signer.sign(sa.private_key))}`;
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: jwt }),
    signal: AbortSignal.timeout(10000),
  });
  const j = (await res.json()) as { access_token?: string; expires_in?: number; error_description?: string };
  if (!res.ok || !j.access_token) throw new Error(`Google sign-in failed: ${j.error_description ?? res.status}`);
  cached = { token: j.access_token, exp: now + (j.expires_in ?? 3600), email: sa.client_email };
  return j.access_token;
}

export interface GEventTime {
  dateTime?: string;
  date?: string;
  timeZone?: string;
}
export interface GEvent {
  id: string;
  status: "confirmed" | "tentative" | "cancelled";
  summary?: string;
  description?: string;
  location?: string;
  start?: GEventTime;
  end?: GEventTime;
  updated: string;
  etag: string;
  htmlLink?: string;
  transparency?: string;
  extendedProperties?: { private?: Record<string, string> };
}

async function call<T>(sa: ServiceAccount, path: string, init: RequestInit = {}): Promise<T> {
  const token = await accessToken(sa);
  const res = await fetch(`https://www.googleapis.com/calendar/v3${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
    signal: AbortSignal.timeout(15000),
    cache: "no-store",
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = (body as { error?: { message?: string } }).error?.message ?? `HTTP ${res.status}`;
    const hint =
      res.status === 404 || res.status === 403
        ? " (is the calendar shared with the service account with 'Make changes to events'?)"
        : "";
    throw new Error(`Google Calendar: ${msg}${hint}`);
  }
  return body as T;
}

const cal = (id: string) => `/calendars/${encodeURIComponent(id)}`;

export async function listEvents(sa: ServiceAccount, calendarId: string, timeMin: Date, timeMax: Date): Promise<GEvent[]> {
  const out: GEvent[] = [];
  let pageToken: string | undefined;
  do {
    const q = new URLSearchParams({
      timeMin: timeMin.toISOString(),
      timeMax: timeMax.toISOString(),
      singleEvents: "true",
      showDeleted: "true",
      maxResults: "2500",
      orderBy: "startTime",
    });
    if (pageToken) q.set("pageToken", pageToken);
    const r = await call<{ items?: GEvent[]; nextPageToken?: string }>(sa, `${cal(calendarId)}/events?${q}`);
    out.push(...(r.items ?? []));
    pageToken = r.nextPageToken;
  } while (pageToken && out.length < 10000);
  return out;
}

export function insertEvent(sa: ServiceAccount, calendarId: string, ev: Partial<GEvent>) {
  return call<GEvent>(sa, `${cal(calendarId)}/events?sendUpdates=none`, { method: "POST", body: JSON.stringify(ev) });
}

export function patchEvent(sa: ServiceAccount, calendarId: string, eventId: string, ev: Partial<GEvent>) {
  return call<GEvent>(sa, `${cal(calendarId)}/events/${encodeURIComponent(eventId)}?sendUpdates=none`, {
    method: "PATCH",
    body: JSON.stringify(ev),
  });
}

/** Cheap connection test: reads one event window. */
export async function testConnection(sa: ServiceAccount, calendarId: string) {
  const now = new Date();
  await listEvents(sa, calendarId, now, new Date(now.getTime() + 86400000));
}
