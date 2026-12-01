"use client";

import { useMemo, useState } from "react";
import type { PublicCalendarConfig } from "@/lib/calendar/config";
import type { Appointment, CalendarSyncSummary } from "@/lib/calendar/types";
import { TEMP_BADGE_TEXT } from "@/lib/calendar/types";
import { zonedToUtc } from "@/lib/mileage/ics";
import { CalendarView } from "./CalendarView";

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) } });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error ?? `Request failed (${res.status})`);
  return body as T;
}

function ago(iso: string | null | undefined) {
  if (!iso) return "never";
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 90) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} days ago`;
}

const SOURCE: Record<string, string> = {
  admin: "Added in dashboard",
  intake: "Inquiry form",
  booking: "Booking form",
  google: "Google Calendar",
};

interface Form {
  id?: string;
  appt?: Appointment;
  title: string;
  service_name: string;
  date: string;
  start: string;
  end: string;
  all_day: boolean;
  address: string;
  notes: string;
}

export function AppointmentsBoard({
  initial,
  config,
  initialLast,
}: {
  initial: Appointment[];
  config: PublicCalendarConfig;
  initialLast: CalendarSyncSummary | null;
}) {
  const tz = config.timezone;
  const [items, setItems] = useState(initial);
  const [last, setLast] = useState(initialLast);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);
  const [form, setForm] = useState<Form | null>(null);

  const ymd = (iso: string) =>
    new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
  const hm = (iso: string) =>
    new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso));
  const dayLabel = (iso: string) =>
    new Date(iso).toLocaleDateString("en-US", { timeZone: tz, weekday: "short", month: "short", day: "numeric" });
  const timeLabel = (iso: string) => new Date(iso).toLocaleTimeString("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit" });

  const toIso = (date: string, time: string) => {
    const [y, m, d] = date.split("-").map(Number);
    const [h, mi] = (time || "00:00").split(":").map(Number);
    return zonedToUtc(y, m, d, h, mi, 0, tz).toISOString();
  };

  const [range, setRange] = useState(() => ({ from: Date.now() - 30 * 86400000, to: Date.now() + 365 * 86400000 }));
  async function reload(r = range) {
    const q = new URLSearchParams({ from: new Date(r.from).toISOString(), to: new Date(r.to).toISOString() });
    setItems(await api<Appointment[]>(`/api/appointments?${q}`));
  }
  function widenRange(from: Date, to: Date) {
    const r = { from: Math.min(range.from, from.getTime()), to: Math.max(range.to, to.getTime()) };
    if (r.from === range.from && r.to === range.to) return;
    setRange(r);
    reload(r).catch(() => null);
  }

  async function syncNow() {
    setBusy("sync");
    setMsg(null);
    try {
      const s = await api<CalendarSyncSummary>("/api/calendar/sync", { method: "POST" });
      setLast(s);
      await reload();
      setMsg({
        text: s.errors.length
          ? `Sync finished with a problem: ${s.errors[0]}`
          : `Synced: ${s.pushed} sent to Google, ${s.imported} new from Google, ${s.updated_from_calendar} updated.`,
        error: s.errors.length > 0,
      });
    } catch (e) {
      setMsg({ text: (e as Error).message, error: true });
    } finally {
      setBusy(null);
    }
  }

  async function act(a: Appointment, action: "confirm" | "complete" | "cancel" | "reopen") {
    if (action === "cancel" && !confirm(`Cancel "${a.title}"? It stays in the list (and in Google as CANCELLED).`)) return;
    setBusy(a.id);
    setMsg(null);
    try {
      const r = await api<Appointment>(`/api/appointments/${a.id}`, { method: "PATCH", body: JSON.stringify({ action }) });
      await reload();
      setMsg({
        text:
          r.sync_state === "error"
            ? `Saved in the dashboard, but Google Calendar said: ${r.sync_error}`
            : action === "complete"
              ? "Marked complete. The mileage trip is logged automatically if the appointment has an address."
              : "Saved.",
        error: r.sync_state === "error",
      });
    } catch (e) {
      setMsg({ text: (e as Error).message, error: true });
    } finally {
      setBusy(null);
    }
  }

  function openNew(day?: string) {
    const d = day ?? ymd(new Date(Date.now() + 86400000).toISOString());
    setForm({ title: "", service_name: "", date: d, start: "10:00", end: "12:00", all_day: false, address: "", notes: "" });
  }
  function openEdit(a: Appointment) {
    setForm({
      id: a.id,
      appt: a,
      title: a.title,
      service_name: a.service_name ?? "",
      date: ymd(a.starts_at),
      start: a.all_day ? "10:00" : hm(a.starts_at),
      end: a.all_day ? "12:00" : hm(a.ends_at),
      all_day: a.all_day,
      address: a.address ?? "",
      notes: a.notes ?? "",
    });
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    setBusy("form");
    setMsg(null);
    try {
      const starts_at = toIso(form.date, form.all_day ? "00:00" : form.start);
      const ends_at = toIso(form.date, form.all_day ? "23:59" : form.end);
      const body = {
        title: form.title.trim() || null,
        service_name: form.service_name.trim() || null,
        starts_at,
        ends_at,
        all_day: form.all_day,
        address: form.address.trim() || null,
        notes: form.notes.trim() || null,
      };
      const r = form.id
        ? await api<Appointment>(`/api/appointments/${form.id}`, {
            method: "PATCH",
            body: JSON.stringify({ ...body, title: body.title ?? undefined }),
          })
        : await api<Appointment>("/api/appointments", { method: "POST", body: JSON.stringify(body) });
      setForm(null);
      await reload();
      setMsg({
        text:
          r.sync_state === "synced"
            ? "Saved and written to Google Calendar."
            : r.sync_state === "error"
              ? `Saved in the dashboard, but Google Calendar said: ${r.sync_error}`
              : config.mode === "ics"
                ? "Saved in the dashboard. The calendar link is view-only for now, so this is not written to Google Calendar until write access (service account) is added."
                : "Saved in the dashboard (Google Calendar not connected yet).",
        error: r.sync_state === "error",
      });
    } catch (err) {
      setMsg({ text: (err as Error).message, error: true });
    } finally {
      setBusy(null);
    }
  }

  const now = Date.now();
  const groups = useMemo(() => {
    const requests = items.filter((a) => a.status === "requested");
    const upcoming = items.filter((a) => a.status === "scheduled" && new Date(a.ends_at).getTime() >= now);
    const past = items
      .filter((a) => a.status !== "requested" && !(a.status === "scheduled" && new Date(a.ends_at).getTime() >= now))
      .filter((a) => new Date(a.ends_at).getTime() >= now - 30 * 86400000 && new Date(a.starts_at).getTime() <= now)
      .reverse();
    return { requests, upcoming, past };
  }, [items, now]);

  const syncChip = (a: Appointment) =>
    a.sync_state === "synced" ? (
      <span className="ap-chip teal">In Google Calendar</span>
    ) : a.sync_state === "error" ? (
      <span className="ap-chip err" title={a.sync_error ?? ""}>Calendar error</span>
    ) : a.sync_state === "pending" ? (
      <span className="ap-chip warn">Waiting to sync</span>
    ) : (
      <span className="ap-chip muted">{config.mode === "ics" ? "Dashboard only (calendar is view-only)" : "Dashboard only"}</span>
    );

  const row = (a: Appointment) => {
    const ended = new Date(a.ends_at).getTime() < now;
    return (
      <div key={a.id} className={`ap-item ${a.status}`}>
        <div className="ap-when">
          {dayLabel(a.starts_at)}
          <span>{a.all_day ? (a.status === "requested" ? "Time not set" : "All day") : `${timeLabel(a.starts_at)} – ${timeLabel(a.ends_at)}`}</span>
        </div>
        <div>
          <div className="ap-title">{a.title}</div>
          <div className="ap-meta">
            {a.address && <span>{a.address}</span>}
            {a.customer?.phone && <span>{a.customer.phone}</span>}
            <span className="ap-chip">{SOURCE[a.source] ?? a.source}</span>
            {a.status === "completed" && <span className="ap-chip teal">Completed</span>}
            {a.status === "cancelled" && <span className="ap-chip muted">Cancelled</span>}
            {syncChip(a)}
            {a.google_html_link && (
              <a href={a.google_html_link} target="_blank" rel="noreferrer">
                Open in Google
              </a>
            )}
          </div>
          {a.notes && <div className="muted mt-small" style={{ marginTop: 4 }}>{a.notes}</div>}
        </div>
        <div className="ap-actions">
          {a.status === "requested" && (
            <>
              <button disabled={!!busy} onClick={() => openEdit(a)} className="secondary">Set time</button>
              <button disabled={!!busy} onClick={() => act(a, "confirm")}>Confirm</button>
            </>
          )}
          {a.status === "scheduled" && (
            <>
              <button disabled={!!busy} onClick={() => openEdit(a)} className="secondary">Edit</button>
              {ended && <button disabled={!!busy} onClick={() => act(a, "complete")}>Mark complete</button>}
              {!ended && (
                <button disabled={!!busy} onClick={() => act(a, "complete")} className="secondary">Mark complete</button>
              )}
            </>
          )}
          {(a.status === "requested" || a.status === "scheduled") && (
            <button disabled={!!busy} onClick={() => act(a, "cancel")} className="secondary">Cancel</button>
          )}
          {(a.status === "cancelled" || a.status === "completed") && (
            <button disabled={!!busy} onClick={() => act(a, "reopen")} className="secondary">Reopen</button>
          )}
        </div>
      </div>
    );
  };

  const modeText =
    config.mode === "google"
      ? "Connected – two-way (dashboard ⇄ Google Calendar)"
      : config.mode === "ics"
        ? "View-only (iCal feed) – events added in Google Calendar show here after a sync. Appointments made or changed here are NOT written to Google Calendar until write access (service account) is added."
        : "Not connected yet – appointments are saved in the dashboard only";

  return (
    <div className="ap mt">
      <div className="ap-head">
        <div className="stack" style={{ gap: 6 }}>
          <h1>Appointments</h1>
          {config.temp && (
            <span className="ap-temp">
              <b>TEMP</b> {TEMP_BADGE_TEXT}
            </span>
          )}
        </div>
        <div className="row">
          <button onClick={syncNow} disabled={!!busy} className="secondary">
            {busy === "sync" ? "Syncing…" : config.mode === "ics" ? "Read from Google now" : "Sync with Google now"}
          </button>
          <button onClick={() => openNew()} disabled={!!busy}>+ New appointment</button>
        </div>
      </div>

      <CalendarView
        items={items}
        tz={tz}
        onSelect={openEdit}
        onNewOnDay={(d) => openNew(d)}
        onRangeChange={widenRange}
      />

      {msg && (
        <div className={`card mt-small ${msg.error ? "mt-warn" : ""}`} style={{ marginBottom: 12 }}>
          {msg.text}
        </div>
      )}

      <div className="card ap-conn">
        <div className="mt-eyebrow dark">Calendar connection {config.temp ? "(TEMP)" : ""}</div>
        <dl>
          <dt>Account</dt>
          <dd>{config.accountLabel}</dd>
          <dt>Status</dt>
          <dd>
            <span className={`ap-chip ${config.mode === "google" ? "teal" : config.mode === "ics" ? "warn" : "muted"}`}>{config.mode === "google" ? "two-way" : config.mode === "ics" ? "view-only" : "off"}</span>{" "}
            {modeText}
          </dd>
          {config.calendarId && (
            <>
              <dt>Calendar</dt>
              <dd>{config.calendarId}</dd>
            </>
          )}
          {config.serviceAccountEmail && (
            <>
              <dt>Shared with</dt>
              <dd>{config.serviceAccountEmail}</dd>
            </>
          )}
          <dt>Last sync</dt>
          <dd>
            {ago(last?.ran_at)}
            {last?.errors?.length ? <span className="mt-warn"> · {last.errors[0]}</span> : null}
          </dd>
          <dt>Time zone</dt>
          <dd>{tz}</dd>
        </dl>
        {config.problems.map((p) => (
          <div key={p} className="mt-small mt-warn">{p}</div>
        ))}
        <div className="muted mt-small">
          {config.mode === "google"
            ? "Inquiry-form requests with a date appear below as REQUEST and on the calendar as a tentative all-day event. "
            : "Inquiry-form requests with a date appear below as REQUEST (dashboard only while the calendar is view-only). "}
          Events added straight in Google Calendar show up here after a sync (automatic daily, and whenever you press the button;
          Google&apos;s feed can take a few minutes to update). No invitations are ever sent. Completed appointments with an address
          feed the Mileage Tracker.
        </div>
      </div>

      <div className="ap-section">
        <h2>Requests</h2>
        <span className="muted mt-small">from the inquiry form – not confirmed yet</span>
      </div>
      <div className="ap-list">
        {groups.requests.length ? groups.requests.map(row) : <div className="muted mt-small">No open requests.</div>}
      </div>

      <div className="ap-section">
        <h2>Upcoming</h2>
      </div>
      <div className="ap-list">
        {groups.upcoming.length ? groups.upcoming.map(row) : <div className="muted mt-small">Nothing scheduled.</div>}
      </div>

      <div className="ap-section">
        <h2>Past 30 days</h2>
        <span className="muted mt-small">mark shoots complete to move them to upload and log mileage</span>
      </div>
      <div className="ap-list">
        {groups.past.length ? groups.past.map(row) : <div className="muted mt-small">Nothing in the last 30 days.</div>}
      </div>

      {form && (
        <div className="mt-modal" onClick={(e) => e.target === e.currentTarget && setForm(null)}>
          <form className="card stack" onSubmit={save}>
            <h2 style={{ margin: 0 }}>{form.id ? "Edit appointment" : "New appointment"}</h2>
            {form.appt && (
              <div className="ap-meta" style={{ marginTop: 0 }}>
                <span className={`ap-pill ${form.appt.status}`} style={{ width: "auto", display: "inline-block", margin: 0 }}>
                  {form.appt.status === "requested" ? "Request" : form.appt.status === "scheduled" ? "Confirmed" : form.appt.status === "completed" ? "Completed" : "Cancelled"}
                </span>
                <span className="ap-chip">{SOURCE[form.appt.source] ?? form.appt.source}</span>
                {form.appt.customer && <span>{form.appt.customer.full_name}{form.appt.customer.phone ? ` · ${form.appt.customer.phone}` : ""}</span>}
                {form.appt.google_html_link && <a href={form.appt.google_html_link} target="_blank" rel="noreferrer">Open in Google</a>}
              </div>
            )}
            {form.appt?.source === "google" && config.mode !== "google" && (
              <div className="mt-small mt-warn">
                This event comes from the Google Calendar, which is view-only for now. Change its time or place in Google
                Calendar; edits made here would be replaced at the next sync. You can still mark it complete here.
              </div>
            )}
            {config.temp && (
              <span className="ap-temp" style={{ justifySelf: "start" }}>
                <b>TEMP</b>{" "}
                {config.mode === "google"
                  ? "Goes on the New England Home Finders calendar"
                  : "Saved in the dashboard only – the New England Home Finders calendar is view-only for now"}
              </span>
            )}
            <div className="grid2">
              <label>
                Title
                <input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g. Listing photos – 12 Elm St" />
              </label>
              <label>
                Service
                <input value={form.service_name} onChange={(e) => setForm({ ...form, service_name: e.target.value })} placeholder="e.g. Real Estate Photos" />
              </label>
              <label>
                Date
                <input type="date" required value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
              </label>
              <label className="mt-check">
                <input type="checkbox" checked={form.all_day} onChange={(e) => setForm({ ...form, all_day: e.target.checked })} /> All day / time not set
              </label>
              {!form.all_day && (
                <>
                  <label>
                    Start ({tz.split("/")[1]?.replace("_", " ")} time)
                    <input type="time" required value={form.start} onChange={(e) => setForm({ ...form, start: e.target.value })} />
                  </label>
                  <label>
                    End
                    <input type="time" required value={form.end} onChange={(e) => setForm({ ...form, end: e.target.value })} />
                  </label>
                </>
              )}
            </div>
            <label>
              Address
              <input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} placeholder="Street, town, state" />
            </label>
            <label>
              Notes
              <textarea rows={3} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
            </label>
            {form.appt && (
              <div className="row">
                {form.appt.status === "requested" && (
                  <button type="button" disabled={!!busy} onClick={() => { const a = form.appt!; setForm(null); act(a, "confirm"); }}>Confirm</button>
                )}
                {form.appt.status === "scheduled" && (
                  <button type="button" disabled={!!busy} onClick={() => { const a = form.appt!; setForm(null); act(a, "complete"); }}>Mark complete</button>
                )}
                {(form.appt.status === "requested" || form.appt.status === "scheduled") && (
                  <button type="button" className="secondary" disabled={!!busy} onClick={() => { const a = form.appt!; setForm(null); act(a, "cancel"); }}>Cancel appointment</button>
                )}
                {(form.appt.status === "cancelled" || form.appt.status === "completed") && (
                  <button type="button" className="secondary" disabled={!!busy} onClick={() => { const a = form.appt!; setForm(null); act(a, "reopen"); }}>Reopen</button>
                )}
              </div>
            )}
            <div className="row">
              <button type="submit" disabled={busy === "form"}>{busy === "form" ? "Saving…" : "Save"}</button>
              <button type="button" className="secondary" onClick={() => setForm(null)}>Close</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
