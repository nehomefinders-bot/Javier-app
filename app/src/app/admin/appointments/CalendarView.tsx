"use client";

import { useMemo, useState } from "react";
import type { Appointment } from "@/lib/calendar/types";

/**
 * Native calendar (month / week / agenda) for the Appointments page.
 * Ported from the original dashboard's Appointments calendar grid
 * (src/index.html, JR_APPT_* blocks), now showing real data: events synced
 * from the TEMP Google Calendar plus dashboard appointments.
 * A Google Calendar embed is not possible while the TEMP calendar is private.
 */

type View = "month" | "week" | "agenda";

const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const STATUS_LABEL: Record<string, string> = {
  requested: "Request",
  scheduled: "Confirmed",
  completed: "Completed",
  cancelled: "Cancelled",
};

// Plain calendar-date helpers on "YYYY-MM-DD" (no time zone drift)
const toD = (ymd: string) => new Date(`${ymd}T12:00:00Z`);
const fromD = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (ymd: string, n: number) => {
  const d = toD(ymd);
  d.setUTCDate(d.getUTCDate() + n);
  return fromD(d);
};
const dow = (ymd: string) => toD(ymd).getUTCDay();

export function CalendarView({
  items,
  tz,
  onSelect,
  onNewOnDay,
  onRangeChange,
}: {
  items: Appointment[];
  tz: string;
  onSelect: (a: Appointment) => void;
  onNewOnDay: (ymd: string) => void;
  onRangeChange?: (from: Date, to: Date) => void;
}) {
  const ymdIn = (iso: string | Date) =>
    new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
  const today = ymdIn(new Date());
  const [view, setView] = useState<View>("month");
  const [anchor, setAnchor] = useState(today); // any day inside the visible period

  const timeLabel = (iso: string) =>
    new Date(iso).toLocaleTimeString("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit" }).replace(":00", "").replace(" ", "").toLowerCase();

  // Events by local day (all-day / multi-day events appear on each day)
  const byDay = useMemo(() => {
    const map: Record<string, Appointment[]> = {};
    for (const a of items) {
      const s = ymdIn(a.starts_at);
      let e = ymdIn(a.ends_at);
      if (e < s) e = s;
      for (let d = s, i = 0; d <= e && i < 62; d = addDays(d, 1), i++) (map[d] ??= []).push(a);
    }
    for (const k of Object.keys(map)) {
      map[k].sort((x, y) => Number(y.all_day) - Number(x.all_day) || x.starts_at.localeCompare(y.starts_at));
    }
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, tz]);

  // Visible days
  const { days, title } = useMemo(() => {
    if (view === "month") {
      const first = `${anchor.slice(0, 7)}-01`;
      const start = addDays(first, -dow(first));
      const nextMonth = fromD(new Date(Date.UTC(+anchor.slice(0, 4), +anchor.slice(5, 7), 1, 12)));
      const out: string[] = [];
      for (let d = start; d < nextMonth || dow(d) !== 0; d = addDays(d, 1)) out.push(d);
      return {
        days: out,
        title: toD(first).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" }),
      };
    }
    if (view === "week") {
      const start = addDays(anchor, -dow(anchor));
      const out = Array.from({ length: 7 }, (_, i) => addDays(start, i));
      const f = (d: string, o: Intl.DateTimeFormatOptions) => toD(d).toLocaleDateString("en-US", { ...o, timeZone: "UTC" });
      return { days: out, title: `${f(out[0], { month: "short", day: "numeric" })} – ${f(out[6], { month: "short", day: "numeric", year: "numeric" })}` };
    }
    const out = Array.from({ length: 60 }, (_, i) => addDays(anchor, i));
    return { days: out, title: `Next 60 days from ${toD(anchor).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })}` };
  }, [view, anchor]);

  function move(dir: -1 | 1) {
    let next: string;
    if (view === "month") {
      const y = +anchor.slice(0, 4);
      const m = +anchor.slice(5, 7) - 1 + dir;
      next = fromD(new Date(Date.UTC(y, m, 1, 12)));
    } else next = addDays(anchor, dir * (view === "week" ? 7 : 60));
    setAnchor(next);
    if (onRangeChange) {
      onRangeChange(toD(addDays(next, -7)), toD(addDays(next, view === "agenda" ? 61 : 43)));
    }
  }

  const pill = (a: Appointment, d: string) => {
    const timed = !a.all_day && ymdIn(a.starts_at) === d;
    return (
      <button
        type="button"
        key={a.id + d}
        className={`ap-pill ${a.status}`}
        title={`${STATUS_LABEL[a.status]} · ${a.title}${a.address ? ` · ${a.address}` : ""}${a.source === "google" ? " · from Google Calendar" : ""}`}
        onClick={(e) => {
          e.stopPropagation();
          onSelect(a);
        }}
      >
        {timed && <span className="t">{timeLabel(a.starts_at)}</span>}
        {a.status === "requested" ? "REQ · " : ""}
        {a.title}
      </button>
    );
  };

  return (
    <div className="ap-cal card">
      <div className="ap-cal-head">
        <div className="row" style={{ gap: 6 }}>
          <button type="button" className="secondary" onClick={() => move(-1)} aria-label="Previous">‹</button>
          <button type="button" className="secondary" onClick={() => { setAnchor(today); }}>Today</button>
          <button type="button" className="secondary" onClick={() => move(1)} aria-label="Next">›</button>
          <h3>{title}</h3>
        </div>
        <div className="mt-tabs" role="tablist" style={{ marginBottom: 0 }}>
          {(["month", "week", "agenda"] as View[]).map((v) => (
            <button key={v} type="button" role="tab" aria-selected={view === v} className={view === v ? "active" : ""} onClick={() => setView(v)}>
              {v[0].toUpperCase() + v.slice(1)}
            </button>
          ))}
        </div>
      </div>

      <div className="ap-legend">
        {Object.entries(STATUS_LABEL).map(([k, l]) => (
          <span key={k}><i className={`ap-dot ${k}`} />{l}</span>
        ))}
        <span className="muted">Click a day to add · click an event to open it</span>
      </div>

      {view !== "agenda" ? (
        <div className={`ap-grid ${view}`}>
          {DOW.map((d) => (
            <div key={d} className="ap-dow">{d}</div>
          ))}
          {days.map((d) => {
            const evs = byDay[d] ?? [];
            const outside = view === "month" && d.slice(0, 7) !== anchor.slice(0, 7);
            const max = view === "month" ? 3 : 50;
            return (
              <div
                key={d}
                className={`ap-day${outside ? " outside" : ""}${d === today ? " today" : ""}`}
                onClick={() => onNewOnDay(d)}
              >
                <span className="num">
                  {view === "week" ? `${DOW[dow(d)]} ` : ""}
                  {+d.slice(8)}
                </span>
                {evs.slice(0, max).map((a) => pill(a, d))}
                {evs.length > max && (
                  <button
                    type="button"
                    className="ap-more"
                    onClick={(e) => {
                      e.stopPropagation();
                      setAnchor(d);
                      setView("week");
                    }}
                  >
                    +{evs.length - max} more
                  </button>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="ap-agenda">
          {days.filter((d) => byDay[d]?.length).length === 0 && <div className="muted mt-small">Nothing in this period.</div>}
          {days
            .filter((d) => byDay[d]?.length)
            .map((d) => (
              <div key={d} className="ap-agenda-day">
                <div className="ap-agenda-date">
                  {toD(d).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" })}
                </div>
                <div className="ap-agenda-evs">{byDay[d].map((a) => pill(a, d))}</div>
              </div>
            ))}
        </div>
      )}
      <div className="muted mt-small" style={{ marginTop: 8 }}>Times shown in {tz.replace("_", " ")} time.</div>
    </div>
  );
}
