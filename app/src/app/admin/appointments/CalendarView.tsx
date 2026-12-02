"use client";

import { useMemo, useState } from "react";
import type { Appointment, AvailabilityBlock } from "@/lib/calendar/types";

/**
 * Native calendar (month / week / day / agenda) for the Appointments page.
 * Ported from the original dashboard's Appointments calendar grid
 * (src/index.html, JR_APPT_* blocks), now showing real data: events synced
 * from the TEMP Google Calendar, dashboard appointments, and blocked-off time.
 * A Google Calendar embed is not possible while the TEMP calendar is private.
 */

type View = "month" | "week" | "day" | "agenda";

const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const STATUS_LABEL: Record<string, string> = {
  requested: "Request",
  scheduled: "Confirmed",
  completed: "Completed",
  cancelled: "Cancelled",
};
const DAY_START = 7; // 7am
const DAY_END = 20; // 8pm
const HOUR_PX = 48;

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
  blocks = [],
  tz,
  onSelect,
  onSelectBlock,
  onNewOnDay,
  onRangeChange,
}: {
  items: Appointment[];
  blocks?: AvailabilityBlock[];
  tz: string;
  onSelect: (a: Appointment) => void;
  onSelectBlock?: (b: AvailabilityBlock) => void;
  onNewOnDay: (ymd: string, time?: string) => void;
  onRangeChange?: (from: Date, to: Date) => void;
}) {
  const ymdIn = (iso: string | Date) =>
    new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
  const today = ymdIn(new Date());
  const [view, setView] = useState<View>("month");
  const [anchor, setAnchor] = useState(today); // any day inside the visible period

  const timeLabel = (iso: string) =>
    new Date(iso).toLocaleTimeString("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit" }).replace(":00", "").replace(" ", "").toLowerCase();
  const hm = (iso: string) =>
    new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso));

  const minutesInDay = (iso: string, d: string) => {
    if (ymdIn(iso) !== d) return ymdIn(iso) < d ? 0 : 24 * 60;
    const [h, m] = hm(iso).split(":").map(Number);
    return h * 60 + m;
  };

  type CalItem = { kind: "appt"; appt: Appointment } | { kind: "block"; block: AvailabilityBlock };
  const byDay = useMemo(() => {
    const map: Record<string, CalItem[]> = {};
    const push = (start: string, end: string, item: CalItem, allDay: boolean) => {
      const s = ymdIn(start);
      let e = ymdIn(end);
      if (e < s) e = s;
      for (let d = s, i = 0; d <= e && i < 62; d = addDays(d, 1), i++) (map[d] ??= []).push(item);
      void allDay;
    };
    for (const a of items) push(a.starts_at, a.ends_at, { kind: "appt", appt: a }, a.all_day);
    for (const b of blocks) push(b.starts_at, b.ends_at, { kind: "block", block: b }, b.all_day);
    for (const k of Object.keys(map)) {
      map[k].sort((x, y) => {
        const xs = x.kind === "appt" ? x.appt.starts_at : x.block.starts_at;
        const ys = y.kind === "appt" ? y.appt.starts_at : y.block.starts_at;
        const xa = x.kind === "appt" ? x.appt.all_day : x.block.all_day;
        const ya = y.kind === "appt" ? y.appt.all_day : y.block.all_day;
        return Number(ya) - Number(xa) || Number(x.kind === "block") - Number(y.kind === "block") || xs.localeCompare(ys);
      });
    }
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, blocks, tz]);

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
    if (view === "day") {
      return {
        days: [anchor],
        title: toD(anchor).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone: "UTC" }),
      };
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
    } else if (view === "week") next = addDays(anchor, dir * 7);
    else if (view === "day") next = addDays(anchor, dir);
    else next = addDays(anchor, dir * 60);
    setAnchor(next);
    if (onRangeChange) {
      onRangeChange(toD(addDays(next, -7)), toD(addDays(next, view === "agenda" ? 61 : 43)));
    }
  }

  const apptPill = (a: Appointment, d: string) => {
    const timed = !a.all_day && ymdIn(a.starts_at) === d;
    return (
      <button
        type="button"
        key={a.id + d}
        className={`ap-pill ${a.status}${a.ready_for_upload ? " ready" : ""}`}
        title={`${STATUS_LABEL[a.status]} · ${a.customer?.full_name ? a.customer.full_name + " · " : ""}${a.title}${a.address ? ` · ${a.address} · travel time is an estimate` : ""}${a.ready_for_upload ? " · Ready for upload" : ""}${a.source === "google" ? " · from Google Calendar" : ""}`}
        onClick={(e) => {
          e.stopPropagation();
          onSelect(a);
        }}
      >
        {timed && <span className="t">{timeLabel(a.starts_at)}</span>}
        {a.status === "requested" ? "REQ · " : ""}
        {a.ready_for_upload ? "⬆ " : ""}
        {a.customer?.full_name ? `${a.customer.full_name} · ${a.title}` : a.title}
      </button>
    );
  };

  const blockPill = (b: AvailabilityBlock, d: string) => {
    const timed = !b.all_day && ymdIn(b.starts_at) === d;
    return (
      <button
        type="button"
        key={"b" + b.id + d}
        className="ap-pill block"
        title={`Unavailable · ${b.title}${timed ? ` · ${timeLabel(b.starts_at)}–${timeLabel(b.ends_at)}` : " · all day"}`}
        onClick={(e) => {
          e.stopPropagation();
          onSelectBlock?.(b);
        }}
      >
        {timed && <span className="t">{timeLabel(b.starts_at)}</span>}
        {b.title || "Unavailable"}
      </button>
    );
  };

  const cellItems = (d: string, max: number) => {
    const evs = byDay[d] ?? [];
    return (
      <>
        {evs.slice(0, max).map((it) => (it.kind === "appt" ? apptPill(it.appt, d) : blockPill(it.block, d)))}
        {evs.length > max && (
          <button
            type="button"
            className="ap-more"
            onClick={(e) => {
              e.stopPropagation();
              setAnchor(d);
              setView("day");
            }}
          >
            +{evs.length - max} more
          </button>
        )}
      </>
    );
  };

  function clickHour(d: string, ev: React.MouseEvent<HTMLDivElement>) {
    const rect = ev.currentTarget.getBoundingClientRect();
    const y = ev.clientY - rect.top;
    const minutes = Math.max(0, Math.round(((y / (HOUR_PX * (DAY_END - DAY_START))) * (DAY_END - DAY_START) * 60) / 15) * 15) + DAY_START * 60;
    const h = Math.min(23, Math.floor(minutes / 60));
    const m = minutes % 60;
    onNewOnDay(d, `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`);
  }

  const dayTimeline = (d: string) => {
    const evs = byDay[d] ?? [];
    const hours = Array.from({ length: DAY_END - DAY_START }, (_, i) => DAY_START + i);
    const allDay = evs.filter((it) => (it.kind === "appt" ? it.appt.all_day : it.block.all_day));
    const timed = evs.filter((it) => !(it.kind === "appt" ? it.appt.all_day : it.block.all_day));
    const height = (DAY_END - DAY_START) * HOUR_PX;
    return (
      <div className="ap-dayview">
        {allDay.length > 0 && (
          <div className="ap-day-allday">
            {allDay.map((it) => (it.kind === "appt" ? apptPill(it.appt, d) : blockPill(it.block, d)))}
          </div>
        )}
        <div className="ap-day-grid">
          <div className="ap-day-labels">
            {hours.map((h) => (
              <div key={h} className="ap-day-label" style={{ height: HOUR_PX }}>
                {((h + 11) % 12) + 1}
                {h < 12 ? "am" : "pm"}
              </div>
            ))}
          </div>
          <div className="ap-day-hours" style={{ height }} onClick={(e) => clickHour(d, e)}>
            {hours.map((h) => (
              <div key={h} className="ap-hour-line" style={{ height: HOUR_PX }} />
            ))}
            {timed.map((it) => {
              const startIso = it.kind === "appt" ? it.appt.starts_at : it.block.starts_at;
              const endIso = it.kind === "appt" ? it.appt.ends_at : it.block.ends_at;
              const topMin = Math.max(minutesInDay(startIso, d), DAY_START * 60);
              const botMin = Math.min(minutesInDay(endIso, d), DAY_END * 60);
              const top = ((topMin - DAY_START * 60) / 60) * HOUR_PX;
              const h = Math.max(22, ((Math.max(botMin, topMin + 30) - topMin) / 60) * HOUR_PX);
              const cls = it.kind === "block" ? "ap-abs block" : `ap-abs ${it.appt.status}${it.appt.ready_for_upload ? " ready" : ""}`;
              const label =
                it.kind === "block"
                  ? `${timeLabel(startIso)} ${it.block.title || "Unavailable"}`
                  : `${timeLabel(startIso)} ${it.appt.status === "requested" ? "REQ · " : ""}${it.appt.customer?.full_name ? it.appt.customer.full_name + " · " : ""}${it.appt.title}`;
              return (
                <button
                  type="button"
                  key={it.kind === "appt" ? it.appt.id : "b" + it.block.id}
                  className={cls}
                  style={{ top, height: h }}
                  title={label}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (it.kind === "appt") onSelect(it.appt);
                    else onSelectBlock?.(it.block);
                  }}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>
      </div>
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
          {(["month", "week", "day", "agenda"] as View[]).map((v) => (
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
        <span><i className="ap-dot block" />Unavailable</span>
        <span><i className="ap-dot ready" />Ready for upload</span>
        <span className="muted">
          {view === "day" ? "Click an empty time to add · click an event or block to open it" : "Click a day to add · click an event to open it"}
        </span>
      </div>

      {view === "day" ? (
        dayTimeline(days[0])
      ) : view !== "agenda" ? (
        <div className={`ap-grid ${view}`}>
          {DOW.map((d) => (
            <div key={d} className="ap-dow">{d}</div>
          ))}
          {days.map((d) => {
            const outside = view === "month" && d.slice(0, 7) !== anchor.slice(0, 7);
            const max = view === "month" ? 3 : 50;
            return (
              <div
                key={d}
                className={`ap-day${outside ? " outside" : ""}${d === today ? " today" : ""}`}
                onClick={() => onNewOnDay(d)}
                onDoubleClick={() => {
                  setAnchor(d);
                  setView("day");
                }}
              >
                <span className="num">
                  {view === "week" ? `${DOW[dow(d)]} ` : ""}
                  {+d.slice(8)}
                </span>
                {cellItems(d, max)}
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
                <div className="ap-agenda-evs">{cellItems(d, 100)}</div>
              </div>
            ))}
        </div>
      )}
      <div className="muted mt-small" style={{ marginTop: 8 }}>Times shown in {tz.replace("_", " ")} time. Double-click a day for the day view.</div>
    </div>
  );
}
