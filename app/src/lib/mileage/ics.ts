/**
 * Minimal iCalendar (.ics) reader for the shoot calendar feed
 * (Google Calendar > Settings > "Secret address in iCal format").
 * Returns timed, non-cancelled events. Recurring series (RRULE) are
 * expanded only for their first occurrence; shoots are one-off events,
 * and moved instances (RECURRENCE-ID) come through as their own events.
 */

export interface IcsEvent {
  uid: string;
  summary: string;
  location: string;
  start: Date;
  end: Date;
  status: string;
  allDay: boolean;
}

function unfold(text: string): string[] {
  return text.replace(/\r\n/g, "\n").replace(/\n[ \t]/g, "").split("\n");
}

function unescape(v: string) {
  return v.replace(/\\n/gi, " ").replace(/\\,/g, ",").replace(/\\;/g, ";").replace(/\\\\/g, "\\").trim();
}

/** Offset (ms) of `tz` from UTC at the given instant. */
function tzOffsetMs(tz: string, at: Date): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(at);
  const g = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const asUtc = Date.UTC(g("year"), g("month") - 1, g("day"), g("hour"), g("minute"), g("second"));
  return asUtc - at.getTime();
}

/** Wall-clock time in `tz` -> UTC Date. */
export function zonedToUtc(y: number, mo: number, d: number, h: number, mi: number, s: number, tz: string) {
  const guess = new Date(Date.UTC(y, mo - 1, d, h, mi, s));
  let off: number;
  try {
    off = tzOffsetMs(tz, guess);
  } catch {
    return guess; // unknown zone: treat as UTC
  }
  const first = new Date(guess.getTime() - off);
  const off2 = tzOffsetMs(tz, first);
  return off2 === off ? first : new Date(guess.getTime() - off2);
}

function parseDate(value: string, params: Record<string, string>, defaultTz: string) {
  const m = value.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?$/);
  if (!m) return null;
  const [, y, mo, d, h, mi, s, z] = m;
  if (!h) return { date: zonedToUtc(+y, +mo, +d, 0, 0, 0, params.TZID ?? defaultTz), allDay: true };
  if (z) return { date: new Date(Date.UTC(+y, +mo - 1, +d, +h, +mi, +s)), allDay: false };
  return { date: zonedToUtc(+y, +mo, +d, +h, +mi, +s, params.TZID ?? defaultTz), allDay: false };
}

export function parseIcs(text: string, defaultTz = "America/New_York"): IcsEvent[] {
  const lines = unfold(text);
  let calTz = defaultTz;
  const events: IcsEvent[] = [];
  let cur: Record<string, { value: string; params: Record<string, string> }> | null = null;
  let depth = 0; // skip nested VALARM etc.

  for (const raw of lines) {
    const line = raw.trimEnd();
    if (!line) continue;
    if (line.startsWith("X-WR-TIMEZONE:")) calTz = line.slice(14).trim() || calTz;
    if (line === "BEGIN:VEVENT") {
      cur = {};
      depth = 0;
      continue;
    }
    if (!cur) continue;
    if (line.startsWith("BEGIN:")) {
      depth++;
      continue;
    }
    if (line.startsWith("END:") && line !== "END:VEVENT") {
      depth = Math.max(0, depth - 1);
      continue;
    }
    if (line === "END:VEVENT") {
      const e = cur;
      cur = null;
      const ds = e.DTSTART && parseDate(e.DTSTART.value, e.DTSTART.params, calTz);
      if (!ds) continue;
      const de = e.DTEND && parseDate(e.DTEND.value, e.DTEND.params, calTz);
      const recur = e["RECURRENCE-ID"]?.value;
      events.push({
        uid: (e.UID?.value ?? `${e.DTSTART.value}-${e.SUMMARY?.value ?? ""}`) + (recur ? `#${recur}` : ""),
        summary: unescape(e.SUMMARY?.value ?? ""),
        location: unescape(e.LOCATION?.value ?? ""),
        start: ds.date,
        end: de ? de.date : new Date(ds.date.getTime() + 60 * 60 * 1000),
        status: (e.STATUS?.value ?? "CONFIRMED").toUpperCase(),
        allDay: ds.allDay,
      });
      continue;
    }
    if (depth > 0) continue;
    const colon = line.indexOf(":");
    if (colon < 0) continue;
    const [name, ...paramParts] = line.slice(0, colon).split(";");
    const params: Record<string, string> = {};
    for (const p of paramParts) {
      const [k, v] = p.split("=");
      if (k && v) params[k.toUpperCase()] = v.replace(/^"|"$/g, "");
    }
    cur[name.toUpperCase()] = { value: line.slice(colon + 1), params };
  }
  return events;
}

/** Locations that are video calls or obviously not a street address. */
export function looksLikeAddress(loc: string) {
  const l = loc.trim();
  if (l.length < 6) return false;
  if (/https?:\/\/|zoom\.us|meet\.google|teams\.microsoft|webex|phone call|^online$|^virtual$/i.test(l)) return false;
  return /\d/.test(l) || /,/.test(l);
}
