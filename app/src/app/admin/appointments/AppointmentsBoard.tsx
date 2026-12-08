"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { PublicCalendarConfig } from "@/lib/calendar/config";
import type { Appointment, AvailabilityBlock, CalendarSyncSummary } from "@/lib/calendar/types";
import { TEMP_BADGE_TEXT } from "@/lib/calendar/types";
import { zonedToUtc } from "@/lib/mileage/ics";
import { Toast } from "@/components/Toast";
import { DemoBadge } from "@/components/DemoBadge";
import { TimePicker12 } from "@/components/TimePicker12";
import { appointmentEmailNotice, emailStatusLabel, isFailedOrSkippedEmail, showResendEmailButton } from "@/lib/email/send-status";
import { CalendarView } from "./CalendarView";
import { AdminSlotPicker, AppointmentTravelHints } from "./AppointmentsTravel";
import { CustomerPicker, type PickedCustomer } from "./CustomerPicker";
import { formatTime12 } from "@/lib/time12";

class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public reasons?: string[],
  ) {
    super(message);
  }
}

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    cache: "no-store",
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...(init?.headers ?? {}) },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(body.error ?? `Request failed (${res.status})`, res.status, body.reasons);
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
  customer: PickedCustomer | null;
  projectId: string;
  slot_override?: boolean;
  override_prompt?: string;
}

export function AppointmentsBoard({
  initial,
  initialBlocks = [],
  config,
  initialLast,
  homeAddress = null,
}: {
  initial: Appointment[];
  initialBlocks?: AvailabilityBlock[];
  config: PublicCalendarConfig;
  initialLast: CalendarSyncSummary | null;
  homeAddress?: string | null;
}) {
  const tz = config.timezone;
  const [items, setItems] = useState(initial);
  const [blocks, setBlocks] = useState(initialBlocks);
  const [last, setLast] = useState(initialLast);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ text: string; error?: boolean; warn?: boolean; at?: number } | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [blockForm, setBlockForm] = useState<Form | null>(null);
  const [filter, setFilter] = useState<"all" | "ready">("all");
  const router = useRouter();

  const initialStamp = initial.map((a) => `${a.id}:${a.status}:${a.starts_at}:${a.updated_at ?? ""}`).join("|");
  const blockStamp = initialBlocks.map((b) => `${b.id}:${b.starts_at}:${b.ends_at}`).join("|");
  useEffect(() => {
    setItems(initial);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialStamp]);
  useEffect(() => {
    setBlocks(initialBlocks);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blockStamp]);

  function upsertItem(row: Appointment) {
    setItems((list) => {
      const i = list.findIndex((a) => a.id === row.id);
      if (i === -1) return [...list, row].sort((a, b) => a.starts_at.localeCompare(b.starts_at));
      const next = list.slice();
      next[i] = { ...list[i], ...row };
      return next;
    });
  }

  function flash(text: string, extra?: { error?: boolean; warn?: boolean }) {
    setMsg({ text, ...extra, at: Date.now() });
  }

  const ymd = (iso: string) =>
    new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
  const hm = (iso: string) =>
    new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso));
  const dayLabel = (iso: string) =>
    new Date(iso).toLocaleDateString("en-US", { timeZone: tz, weekday: "short", month: "short", day: "numeric" });
  const timeLabel = (iso: string) => formatTime12(iso, tz);

  const toIso = (date: string, time: string) => {
    const [y, m, d] = date.split("-").map(Number);
    const [h, mi] = (time || "00:00").split(":").map(Number);
    return zonedToUtc(y, m, d, h, mi, 0, tz).toISOString();
  };

  const [range, setRange] = useState(() => ({ from: Date.now() - 30 * 86400000, to: Date.now() + 365 * 86400000 }));
  async function reload(r = range) {
    const q = new URLSearchParams({ from: new Date(r.from).toISOString(), to: new Date(r.to).toISOString() });
    const [nextItems, nextBlocks] = await Promise.all([
      api<Appointment[]>(`/api/appointments?${q}`),
      api<AvailabilityBlock[]>(`/api/appointments/blocks?${q}`),
    ]);
    setItems(nextItems);
    setBlocks(nextBlocks);
    router.refresh();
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
      upsertItem(r);
      const text =
        r.sync_state === "error"
          ? `Saved in the dashboard, but Google Calendar said: ${r.sync_error}`
          : action === "complete"
            ? "Appointment saved. Marked complete and flagged Ready for upload. The mileage trip is logged automatically if the appointment has an address."
            : action === "cancel"
              ? "Appointment cancelled."
              : action === "reopen"
                ? "Appointment reopened."
                : action === "confirm"
                  ? "Appointment confirmed."
                  : "Appointment saved";
      flash(text, { error: r.sync_state === "error" });
      void reload();
    } catch (e) {
      setMsg({ text: (e as Error).message, error: true });
    } finally {
      setBusy(null);
    }
  }

  function openNew(day?: string, time?: string) {
    const d = day ?? ymd(new Date(Date.now() + 86400000).toISOString());
    const start = time ?? "10:00";
    const [h, mi] = start.split(":").map(Number);
    const endMin = h * 60 + mi + 120;
    const end = `${String(Math.min(23, Math.floor(endMin / 60))).padStart(2, "0")}:${String(endMin % 60).padStart(2, "0")}`;
    setBlockForm(null);
    setForm({ title: "", service_name: "", date: d, start, end, all_day: false, address: "", notes: "", customer: null, projectId: "" });
  }
  function openBlock(day?: string, time?: string, existing?: AvailabilityBlock) {
    const d = day ?? (existing ? ymd(existing.starts_at) : ymd(new Date().toISOString()));
    setForm(null);
    if (existing) {
      setBlockForm({
        id: existing.id,
        title: existing.title,
        service_name: "",
        date: ymd(existing.starts_at),
        start: existing.all_day ? "09:00" : hm(existing.starts_at),
        end: existing.all_day ? "17:00" : hm(existing.ends_at),
        all_day: existing.all_day,
        address: "",
        notes: existing.notes ?? "",
        customer: null,
        projectId: "",
      });
      return;
    }
    const start = time ?? "09:00";
    const [h, mi] = start.split(":").map(Number);
    const endMin = h * 60 + mi + 60;
    const end = `${String(Math.min(23, Math.floor(endMin / 60))).padStart(2, "0")}:${String(endMin % 60).padStart(2, "0")}`;
    setBlockForm({ title: "Unavailable", service_name: "", date: d, start, end, all_day: false, address: "", notes: "", customer: null, projectId: "" });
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
      customer: a.customer_id
        ? {
            id: a.customer_id,
            full_name: a.customer?.full_name ?? "Client",
            email: a.customer?.email ?? null,
            phone: a.customer?.phone ?? null,
            projects: [],
            addresses: [],
          }
        : null,
      projectId: a.project_id ?? "",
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
        customer_id: form.customer?.id ?? null,
        project_id: form.projectId || null,
      };
      const payload = { ...body, title: body.title ?? undefined, slot_override: form.slot_override || undefined };
      let r: Appointment & { travel_warning?: { message: string } | null };
      try {
        r = form.id
          ? await api<Appointment>(`/api/appointments/${form.id}`, { method: "PATCH", body: JSON.stringify(payload) })
          : await api<Appointment>("/api/appointments", { method: "POST", body: JSON.stringify(payload) });
      } catch (err) {
        if (err instanceof ApiError && err.status === 409) {
          setForm({ ...form, override_prompt: err.message, slot_override: false });
          setBusy(null);
          return;
        }
        throw err;
      }
      setForm(null);
      upsertItem(r);
      const savedText =
        r.sync_state === "error"
          ? `Appointment saved, but Google Calendar said: ${r.sync_error}`
          : r.sync_state === "synced"
            ? "Appointment saved and written to Google Calendar."
            : "Appointment saved";
      flash(r.travel_warning ? `${savedText} ${r.travel_warning.message}` : savedText, {
        error: r.sync_state === "error",
        warn: Boolean(r.travel_warning),
      });
      void reload();
    } catch (err) {
      setMsg({ text: (err as Error).message, error: true });
    } finally {
      setBusy(null);
    }
  }

  const now = Date.now();
  const groups = useMemo(() => {
    const ready = items.filter((a) => a.ready_for_upload);
    const base = filter === "ready" ? items.filter((a) => a.ready_for_upload) : items;
    const requests = base.filter((a) => a.status === "requested");
    const upcoming = base.filter((a) => a.status === "scheduled" && new Date(a.ends_at).getTime() >= now);
    const past = base
      .filter((a) => a.status !== "requested" && !(a.status === "scheduled" && new Date(a.ends_at).getTime() >= now))
      .filter((a) => new Date(a.ends_at).getTime() >= now - 30 * 86400000 && new Date(a.starts_at).getTime() <= now)
      .reverse();
    return { requests, upcoming, past, ready };
  }, [items, now, filter]);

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
          <div className="ap-title">{a.customer?.full_name ? `${a.customer.full_name} · ${a.title}` : a.title} <DemoBadge show={a.is_demo} /></div>
          <div className="ap-meta">
            {a.address && <span>{a.address}</span>}
            {a.customer?.phone && <span>{a.customer.phone}</span>}
            <span className="ap-chip">{SOURCE[a.source] ?? a.source}</span>
            {a.status === "completed" && <span className="ap-chip teal">Completed</span>}
            {a.ready_for_upload && <span className="ap-chip ready">Ready for upload</span>}
            {a.slot_override && <span className="ap-chip warn">Slot override</span>}
            {a.status === "cancelled" && <span className="ap-chip muted">Cancelled</span>}
            {appointmentEmailNotice(a) && (
              <span className={`ap-chip ${isFailedOrSkippedEmail(a.email_status) ? "err" : a.email_status === "partial" ? "warn" : "muted"}`}>
                {appointmentEmailNotice(a)}
              </span>
            )}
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
              <button disabled={!!busy} onClick={() => openEdit(a)} className="secondary">Reschedule</button>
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
          <button onClick={() => openBlock()} disabled={!!busy} className="secondary">Block time</button>
          <button onClick={() => openNew()} disabled={!!busy}>+ New appointment</button>
        </div>
      </div>

      <CalendarView
        items={items}
        blocks={blocks}
        tz={tz}
        onSelect={openEdit}
        onSelectBlock={(b) => openBlock(undefined, undefined, b)}
        onNewOnDay={(d, time) => openNew(d, time)}
        onRangeChange={widenRange}
      />

      <div className="mt-tabs" style={{ marginBottom: 12 }}>
        <button type="button" className={filter === "all" ? "active" : ""} onClick={() => setFilter("all")}>All</button>
        <button type="button" className={filter === "ready" ? "active" : ""} onClick={() => setFilter("ready")}>
          Ready for upload{items.some((a) => a.ready_for_upload) ? ` (${items.filter((a) => a.ready_for_upload).length})` : ""}
        </button>
      </div>

      {msg && <Toast key={msg.at ?? msg.text} text={msg.text} error={Boolean(msg.error)} onDone={() => setMsg(null)} />}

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
          feed the Mileage Tracker. Business hours, days off, and the travel radius live in{" "}
          <a href="/admin/settings/scheduling">Settings → Scheduling</a>. Travel times shown here are estimates (Google, OSRM, or the default from Scheduling).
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
        <div className="mt-modal" onClick={(e) => e.target === e.currentTarget && !busy && setForm(null)}>
          <form className="card stack ap-sheet" onSubmit={save}>
            <div className="ap-sheet-body">
            <h2 style={{ margin: 0 }}>{form.id ? (form.appt?.status === "scheduled" ? "Reschedule appointment" : "Edit appointment") : "New appointment"}</h2>
            <CustomerPicker
              value={form.customer}
              projectId={form.projectId}
              onChange={(customer, projectId, address) =>
                setForm({
                  ...form,
                  customer,
                  projectId,
                  address: address && !form.address.trim() ? address : form.address,
                  title: form.title || (customer ? `${form.service_name || "Session"} – ${customer.full_name}` : form.title),
                })
              }
            />
            {form.override_prompt && (
              <div className="mt-small mt-warn">
                {form.override_prompt}
                <label className="mt-check" style={{ marginTop: 8, display: "flex", gap: 8, alignItems: "center" }}>
                  <input
                    type="checkbox"
                    checked={Boolean(form.slot_override)}
                    onChange={(e) => setForm({ ...form, slot_override: e.target.checked })}
                  />
                  Override the recommended slots and book this time anyway
                </label>
              </div>
            )}
            {form.appt && (
              <div className="ap-meta" style={{ marginTop: 0 }}>
                <span className={`ap-pill ${form.appt.status}`} style={{ width: "auto", display: "inline-block", margin: 0 }}>
                  {form.appt.status === "requested" ? "Request" : form.appt.status === "scheduled" ? "Confirmed" : form.appt.status === "completed" ? "Completed" : "Cancelled"}
                </span>
                {form.appt.ready_for_upload && <span className="ap-chip ready">Ready for upload</span>}
                <span className="ap-chip">{SOURCE[form.appt.source] ?? form.appt.source}</span>
                {form.appt.customer && <span>{form.appt.customer.full_name}{form.appt.customer.phone ? ` · ${form.appt.customer.phone}` : ""}</span>}
                {form.appt.google_html_link && <a href={form.appt.google_html_link} target="_blank" rel="noreferrer">Open in Google</a>}
                {appointmentEmailNotice(form.appt) && (
                  <span className={`ap-chip ${isFailedOrSkippedEmail(form.appt.email_status) ? "err" : "muted"}`}>
                    {appointmentEmailNotice(form.appt)}
                  </span>
                )}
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
                    <TimePicker12 required value={form.start} onChange={(v) => setForm({ ...form, start: v })} label="Start time" />
                  </label>
                  <label>
                    End
                    <TimePicker12 required value={form.end} onChange={(v) => setForm({ ...form, end: v })} label="End time" />
                  </label>
                </>
              )}
            </div>
            <label>
              Address
              <input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} placeholder="Street, town, state" />
            </label>
            <AppointmentTravelHints
              address={form.address}
              homeAddress={homeAddress}
              previousAddress={
                items
                  .filter((a) => (a.status === "scheduled" || a.status === "completed") && !a.all_day && a.address && a.id !== form.id)
                  .filter((a) => ymd(a.starts_at) === form.date && hm(a.starts_at) < (form.start || "99:99"))
                  .sort((a, b) => a.starts_at.localeCompare(b.starts_at))
                  .at(-1)?.address ?? null
              }
            />
            {!form.all_day && form.date && (
              <AdminSlotPicker
                date={form.date}
                address={form.address}
                durationMin={(() => {
                  const [sh, sm] = form.start.split(":").map(Number);
                  const [eh, em] = form.end.split(":").map(Number);
                  const mins = eh * 60 + em - (sh * 60 + sm);
                  return mins > 0 ? mins : 60;
                })()}
                tz={tz}
                onPick={(start, end) => setForm({ ...form, start, end })}
              />
            )}
            <label>
              Notes
              <textarea rows={3} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
            </label>
            </div>
            <div className="ap-sheet-footer">
                {form.appt?.status === "requested" && (
                  <button type="button" disabled={!!busy} onClick={() => { const a = form.appt!; setForm(null); act(a, "confirm"); }}>{busy === form.appt.id ? "Saving…" : "Confirm"}</button>
                )}
                {form.appt?.status === "scheduled" && (
                  <button type="button" disabled={!!busy} onClick={() => { const a = form.appt!; setForm(null); act(a, "complete"); }}>{busy === form.appt.id ? "Saving…" : "Mark complete"}</button>
                )}
                {(form.appt?.status === "requested" || form.appt?.status === "scheduled") && (
                  <button type="button" className="secondary" disabled={!!busy} onClick={() => { const a = form.appt!; setForm(null); act(a, "cancel"); }}>Cancel appointment</button>
                )}
                {(form.appt?.status === "cancelled" || form.appt?.status === "completed") && (
                  <button type="button" className="secondary" disabled={!!busy} onClick={() => { const a = form.appt!; setForm(null); act(a, "reopen"); }}>Reopen</button>
                )}
                {form.appt && showResendEmailButton(form.appt) && (
                  <button
                    type="button"
                    className="secondary"
                    disabled={!!busy}
                    onClick={async () => {
                      setBusy("form");
                      setMsg(null);
                      try {
                        const r = await api<{ email_status: string }>(`/api/appointments/${form.appt!.id}`, { method: "PATCH", body: JSON.stringify({ action: "resend_email" }) });
                        setForm((f) => f && f.appt ? { ...f, appt: { ...f.appt, email_status: r.email_status } } : f);
                        upsertItem({ ...form.appt!, email_status: r.email_status });
                        const ok = r.email_status === "sent" || r.email_status === "partial";
                        flash(ok ? "Email sent again." : (emailStatusLabel(r.email_status) ?? "Could not send email."), { error: !ok });
                        void reload();
                      } catch (err) {
                        setMsg({ text: (err as Error).message, error: true });
                      } finally {
                        setBusy(null);
                      }
                    }}
                  >
                    {busy === "form" ? "Sending…" : "Resend email"}
                  </button>
                )}
              <button type="submit" disabled={busy === "form"}>{busy === "form" ? "Saving…" : "Save"}</button>
              <button type="button" className="secondary" disabled={busy === "form"} onClick={() => setForm(null)}>Close</button>
            </div>
          </form>
        </div>
      )}

      {blockForm && (
        <div className="mt-modal" onClick={(e) => e.target === e.currentTarget && !busy && setBlockForm(null)}>
          <form
            className="card stack ap-sheet"
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy("block");
              setMsg(null);
              try {
                const body = {
                  title: blockForm.title.trim() || "Unavailable",
                  starts_at: toIso(blockForm.date, blockForm.all_day ? "00:00" : blockForm.start),
                  ends_at: toIso(blockForm.date, blockForm.all_day ? "23:59" : blockForm.end),
                  all_day: blockForm.all_day,
                  notes: blockForm.notes.trim() || null,
                };
                if (blockForm.id) await api(`/api/appointments/blocks/${blockForm.id}`, { method: "PATCH", body: JSON.stringify(body) });
                else await api("/api/appointments/blocks", { method: "POST", body: JSON.stringify(body) });
                setBlockForm(null);
                await reload();
                setMsg({ text: "Blocked time saved. Recommended booking slots will skip it." });
              } catch (err) {
                setMsg({ text: (err as Error).message, error: true });
              } finally {
                setBusy(null);
              }
            }}
          >
            <div className="ap-sheet-body">
            <h2 style={{ margin: 0 }}>{blockForm.id ? "Blocked time" : "Block time"}</h2>
            <p className="muted mt-small">This time is hidden from recommended booking slots. It does not send calendar invitations.</p>
            <label>
              Label
              <input value={blockForm.title} onChange={(e) => setBlockForm({ ...blockForm, title: e.target.value })} placeholder="e.g. Vacation, Travel, Personal" />
            </label>
            <div className="grid2">
              <label>
                Date
                <input type="date" required value={blockForm.date} onChange={(e) => setBlockForm({ ...blockForm, date: e.target.value })} />
              </label>
              <label className="mt-check">
                <input type="checkbox" checked={blockForm.all_day} onChange={(e) => setBlockForm({ ...blockForm, all_day: e.target.checked })} /> All day
              </label>
              {!blockForm.all_day && (
                <>
                  <label>
                    Start
                    <TimePicker12 required value={blockForm.start} onChange={(v) => setBlockForm({ ...blockForm, start: v })} label="Block start time" />
                  </label>
                  <label>
                    End
                    <TimePicker12 required value={blockForm.end} onChange={(v) => setBlockForm({ ...blockForm, end: v })} label="Block end time" />
                  </label>
                </>
              )}
            </div>
            <label>
              Notes
              <textarea rows={2} value={blockForm.notes} onChange={(e) => setBlockForm({ ...blockForm, notes: e.target.value })} />
            </label>
            </div>
            <div className="ap-sheet-footer">
              <button type="submit" disabled={busy === "block"}>{busy === "block" ? "Saving…" : "Save"}</button>
              {blockForm.id && (
                <button
                  type="button"
                  className="secondary"
                  disabled={!!busy}
                  onClick={async () => {
                    if (!confirm("Remove this blocked time? Recommended slots can use it again.")) return;
                    setBusy("block");
                    try {
                      await api(`/api/appointments/blocks/${blockForm.id}`, { method: "PATCH", body: JSON.stringify({ remove: true }) });
                      setBlockForm(null);
                      await reload();
                      setMsg({ text: "Blocked time removed." });
                    } catch (err) {
                      setMsg({ text: (err as Error).message, error: true });
                    } finally {
                      setBusy(null);
                    }
                  }}
                >
                  Remove block
                </button>
              )}
              <button type="button" className="secondary" onClick={() => setBlockForm(null)}>Close</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
