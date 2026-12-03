"use client";

import { Toast } from "@/components/Toast";
import { DemoBadge } from "@/components/DemoBadge";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { MonthlyMileage, PublicSettings, Trip } from "@/lib/mileage/types";
import { IRS_STANDARD, PURPOSE_OPTIONS, rateFor } from "@/lib/mileage/types";
import { TravelEstimateLabel } from "@/components/TravelEstimateLabel";

type Tab = "live" | "address" | "manual";

const fmtMi = (n: number, d = 1) => n.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
const fmtUsd = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD" });
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const SOURCE_LABEL: Record<string, string> = {
  calendar: "Auto · calendar",
  appointment: "Auto · appointment",
  webhook: "Auto · appointment",
  live: "Live GPS",
  address: "Address",
  manual: "Manual",
};

function ago(iso: string | null) {
  if (!iso) return "never";
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 90) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} days ago`;
}

function haversineMiles(lat1: number, lon1: number, lat2: number, lon2: number) {
  const R = 3958.8;
  const r = (d: number) => (d * Math.PI) / 180;
  const a = Math.sin(r(lat2 - lat1) / 2) ** 2 + Math.cos(r(lat1)) * Math.cos(r(lat2)) * Math.sin(r(lon2 - lon1) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    cache: "no-store",
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...(init?.headers ?? {}) },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error ?? `Request failed (${res.status})`);
  return body as T;
}

interface TripForm {
  trip_date: string;
  miles: string;
  from_address: string;
  to_address: string;
  purpose: string;
  notes: string;
}
const emptyForm = (): TripForm => ({
  trip_date: today(),
  miles: "",
  from_address: "",
  to_address: "",
  purpose: "Photo shoot",
  notes: "",
});

function PurposeSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const known = (PURPOSE_OPTIONS as readonly string[]).includes(value);
  return (
    <select value={known ? value : "Other"} onChange={(e) => onChange(e.target.value)}>
      {PURPOSE_OPTIONS.map((p) => (
        <option key={p}>{p}</option>
      ))}
    </select>
  );
}

export function MileageTracker({
  year,
  initialTrips,
  initialSettings,
  initialMonthly,
}: {
  year: number;
  initialTrips: Trip[];
  initialSettings: PublicSettings;
  initialMonthly: MonthlyMileage[];
}) {
  const [trips, setTrips] = useState(initialTrips);
  const [settings, setSettings] = useState(initialSettings);
  const [monthly, setMonthly] = useState(initialMonthly);
  const [tab, setTab] = useState<Tab>("live");
  const [toast, setToast] = useState<{ text: string; error?: boolean; at?: number } | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [editing, setEditing] = useState<Trip | null>(null);
  const [odometer, setOdometer] = useState(settings.starting_odometer?.toString() ?? "");

  const flash = (text: string, error = false) => {
    setToast({ text, error, at: Date.now() });
  };

  const refresh = useCallback(async () => {
    const [t, m, s] = await Promise.all([
      api<{ trips: Trip[] }>(`/api/mileage/trips?year=${year}`),
      api<{ months: MonthlyMileage[] }>(`/api/mileage/monthly?year=${year}`),
      api<{ settings: PublicSettings }>(`/api/mileage/settings`),
    ]);
    setTrips(t.trips);
    setMonthly(m.months);
    setSettings(s.settings);
  }, [year]);

  const runSync = useCallback(
    async (quiet = false) => {
      setSyncing(true);
      try {
        const r = await api<{ created: number; updated: number; appointments_found: number; errors: string[] }>(
          "/api/mileage/sync",
          { method: "POST" },
        );
        await refresh();
        if (!quiet || r.created || r.updated) {
          flash(
            r.errors.length
              ? `Synced with issues: ${r.errors[0]}`
              : `Synced: ${r.appointments_found} completed appointment(s), ${r.created} new trip(s), ${r.updated} updated`,
            r.errors.length > 0 && !r.created,
          );
        }
      } catch (e) {
        if (!quiet) flash((e as Error).message, true);
      } finally {
        setSyncing(false);
      }
    },
    [refresh],
  );

  // Auto-log on open: pull any newly completed appointments (at most every 10 min).
  const didAuto = useRef(false);
  useEffect(() => {
    if (didAuto.current) return;
    didAuto.current = true;
    const stale = !settings.last_synced_at || Date.now() - new Date(settings.last_synced_at).getTime() > 10 * 60000;
    if (settings.auto_log && stale) void runSync(true);
  }, [settings.auto_log, settings.last_synced_at, runSync]);

  const yearMiles = useMemo(() => trips.reduce((s, t) => s + Number(t.miles), 0), [trips]);
  const startOdo = settings.odometer_year === year || settings.odometer_year == null ? settings.starting_odometer : null;
  const cumulative = (startOdo ?? 0) + yearMiles;
  const deduction = trips.reduce((s, t) => s + t.miles * rateFor(t.trip_date, settings), 0);
  const irs = settings.rate_label === IRS_STANDARD;
  const maxMonth = Math.max(1, ...monthly.map((m) => m.miles));
  const review = trips.filter((t) => t.needs_review).length;

  async function saveTrip(input: Partial<TripForm> & { mode: Tab }) {
    const body = { ...input, miles: Number(input.miles) };
    const r = await api<{ trip: Trip }>("/api/mileage/trips", { method: "POST", body: JSON.stringify(body) });
    if (r.trip) {
      setTrips((list) => {
        const without = list.filter((x) => x.id !== r.trip.id);
        return [r.trip, ...without].sort((a, b) => b.trip_date.localeCompare(a.trip_date));
      });
      const key = r.trip.trip_date.slice(0, 7);
      const miles = Number(r.trip.miles);
      setMonthly((months) => {
        const found = months.some((m) => m.month === key);
        if (!found) return [...months, { month: key, miles }].sort((a, b) => a.month.localeCompare(b.month));
        return months.map((m) => (m.month === key ? { ...m, miles: m.miles + miles } : m));
      });
    }
    flash("Trip saved");
    void refresh();
  }

  async function saveOdometer() {
    const v = odometer.trim() === "" ? null : Number(odometer);
    if (v != null && (!Number.isFinite(v) || v < 0)) return flash("Enter a valid odometer reading", true);
    try {
      const r = await api<{ settings: PublicSettings }>("/api/mileage/settings", {
        method: "PUT",
        body: JSON.stringify({ starting_odometer: v, odometer_year: year }),
      });
      setSettings(r.settings);
      flash("Starting odometer saved");
    } catch (e) {
      flash((e as Error).message, true);
    }
  }

  async function removeTrip(t: Trip) {
    if (!confirm(`Remove the ${t.trip_date} trip (${fmtMi(t.miles)} mi) from the log?`)) return;
    const previous = trips;
    setTrips((list) => list.filter((x) => x.id !== t.id));
    try {
      await api(`/api/mileage/trips/${t.id}`, { method: "DELETE" });
      flash("Trip removed");
      await refresh();
    } catch (e) {
      setTrips(previous);
      flash((e as Error).message, true);
    }
  }

  function exportCsv() {
    const rows = [
      ["Date", "From", "To", "Purpose", "Miles", irs ? "Deduction (IRS rate on trip date)" : `Deduction (@ $${settings.rate_per_mile}/mi)`, "Source", "Notes"],
      ...trips.map((t) => [
        t.trip_date,
        t.from_address ?? "",
        t.to_address ?? "",
        t.purpose,
        t.miles.toFixed(2),
        (t.miles * rateFor(t.trip_date, settings)).toFixed(2),
        SOURCE_LABEL[t.source] ?? t.source,
        [t.appointment_title, t.notes].filter(Boolean).join(" | "),
      ]),
    ];
    const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = `mileage-${year}.csv`;
    a.click();
  }

  return (
    <div className="mt">
      <div className="hero">
        <div>
          <h1>Mileage Tracker</h1>
          <p>
            Every completed appointment is logged automatically with Maps driving distance. Start a live trip, measure
            address to address, or add one by hand.
          </p>
        </div>
        <div className="row">
          <button type="button" className="secondary" onClick={exportCsv} disabled={!trips.length}>
            Export CSV
          </button>
          <button type="button" onClick={() => setTab("manual")}>
            + Log trip
          </button>
        </div>
      </div>

      {toast && <Toast key={toast.at ?? toast.text} text={toast.text} error={toast.error} onDone={() => setToast(null)} />}

      <section className="mt-total">
        <div>
          <div className="mt-eyebrow">Total mileage for {year}</div>
          <div className="mt-big">{fmtMi(cumulative)} mi</div>
          <div className="mt-sub">
            {fmtMi(yearMiles)} mi logged
            {startOdo != null ? ` + ${startOdo.toLocaleString("en-US")} starting` : ""}
          </div>
        </div>
        <div className="mt-odo">
          <label htmlFor="mt-odometer">Starting odometer (January 1st)</label>
          <div className="row">
            <input
              id="mt-odometer"
              type="number"
              inputMode="decimal"
              min={0}
              step="0.1"
              placeholder="e.g. 45000"
              value={odometer}
              onChange={(e) => setOdometer(e.target.value)}
            />
            <button type="button" className="mt-light" onClick={saveOdometer}>
              Save
            </button>
          </div>
        </div>
      </section>

      <section className="mt-cards">
        <div className="card">
          <div className="mt-eyebrow dark">Total miles</div>
          <div className="mt-num">{fmtMi(yearMiles)}</div>
          <div className="muted mt-small">{trips.length} trip{trips.length === 1 ? "" : "s"} logged in {year}</div>
        </div>
        <div className="card">
          <div className="mt-eyebrow dark">Estimated deduction</div>
          <div className="mt-num teal">{fmtUsd(deduction)}</div>
          <div className="muted mt-small">
            {irs ? (year === 2026 ? "IRS rate by trip date: 72.5¢ Jan–Jun, 76¢ Jul–Dec" : "IRS standard rate by trip date") : `@ $${settings.rate_per_mile}/mi (${settings.rate_label})`}
          </div>
        </div>
        <div className="mt-auto">
          <div className="mt-auto-title">
            Auto-log from appointments <span className={`mt-pill${settings.auto_log ? " on" : ""}`}>{settings.auto_log ? "On" : "Off"}</span>
          </div>
          <div className="mt-auto-text">
            {settings.calendar_connected
              ? "Shoot calendar connected."
              : "Connect the shoot calendar in Auto-log settings below."}{" "}
            {settings.home_address ? "Home base set." : "Home base not set yet."} Last sync {ago(settings.last_synced_at)}.
          </div>
          <button type="button" className="mt-light" onClick={() => runSync(false)} disabled={syncing}>
            {syncing ? "Syncing…" : "Sync now"}
          </button>
        </div>
      </section>

      <nav className="mt-tabs" role="tablist">
        {(
          [
            ["live", "Live GPS"],
            ["address", "Address to address"],
            ["manual", "Manual entry"],
          ] as [Tab, string][]
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={tab === k}
            className={tab === k ? "active" : ""}
            onClick={() => setTab(k)}
          >
            {label}
          </button>
        ))}
      </nav>
      <div className="card mt-panel">
        {tab === "live" && <LiveTracker onSave={saveTrip} onError={(m) => flash(m, true)} />}
        {tab === "address" && <RouteCalc home={settings.home_address} onSave={saveTrip} onError={(m) => flash(m, true)} />}
        {tab === "manual" && <ManualEntry onSave={saveTrip} onError={(m) => flash(m, true)} />}
      </div>

      <h2>Business activity overview: miles by month</h2>
      <div className="card mt-months" aria-label={`Monthly mileage ${year}`}>
        {monthly.map((m, i) => (
          <div key={m.month} className="mt-month" title={`${MONTHS[i]} ${year}: ${fmtMi(m.miles)} mi`}>
            <div className="mt-bar-wrap">
              <div className="mt-bar" style={{ height: `${Math.max(2, (m.miles / maxMonth) * 100)}%` }} />
            </div>
            <div className="mt-month-mi">{m.miles ? fmtMi(m.miles, 0) : "–"}</div>
            <div className="mt-month-name">{MONTHS[i]}</div>
          </div>
        ))}
      </div>

      <h2>
        Trips {review > 0 && <span className="mt-review-count">{review} need review</span>}
      </h2>
      {!trips.length ? (
        <div className="card muted">
          No trips yet for {year}. Completed appointments will appear here on their own once the shoot calendar is
          connected, or log one above.
        </div>
      ) : (
        <div className="mt-table-wrap">
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Route</th>
                <th>Purpose</th>
                <th>Source</th>
                <th style={{ textAlign: "right" }}>Miles</th>
                <th style={{ textAlign: "right" }}>Deduction</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {trips.map((t) => (
                <tr key={t.id} className={t.needs_review ? "mt-needs-review" : undefined}>
                  <td>{new Date(`${t.trip_date}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</td>
                  <td>
                    <div className="mt-route">
                      {t.from_address || "—"} <span className="muted">→</span> {t.to_address || "—"}
                    </div>
                    {t.appointment_title && <div className="muted mt-small">{t.appointment_title}</div>}
                    {t.needs_review && <div className="mt-small mt-warn">{t.review_reason}</div>}
                  </td>
                  <td>{t.purpose} <DemoBadge show={t.is_demo} /></td>
                  <td>
                    <span className={`badge mt-src ${t.mode}`}>{SOURCE_LABEL[t.source] ?? t.source}</span>
                    {t.mode === "auto" && t.edited && <div className="muted mt-small">edited</div>}
                  </td>
                  <td className="mt-num-cell">{fmtMi(t.miles)}</td>
                  <td className="mt-num-cell teal">{fmtUsd(t.miles * rateFor(t.trip_date, settings))}</td>
                  <td className="mt-actions">
                    <button type="button" className="secondary" onClick={() => setEditing(t)} aria-label="Edit trip">
                      Edit
                    </button>
                    <button type="button" className="secondary" onClick={() => removeTrip(t)} aria-label="Remove trip">
                      Remove
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <SettingsPanel settings={settings} onSaved={(s) => { setSettings(s); flash("Settings saved"); }} onError={(m) => flash(m, true)} />

      {editing && (
        <EditDialog
          trip={editing}
          onClose={() => setEditing(null)}
          onSaved={async () => {
            setEditing(null);
            await refresh();
            flash("Trip updated");
          }}
          onError={(m) => flash(m, true)}
        />
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Live GPS                                                            */
/* ------------------------------------------------------------------ */
function LiveTracker({
  onSave,
  onError,
}: {
  onSave: (t: Partial<TripForm> & { mode: Tab }) => Promise<void>;
  onError: (m: string) => void;
}) {
  const [status, setStatus] = useState<"idle" | "running" | "stopped">("idle");
  const [miles, setMiles] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [purpose, setPurpose] = useState("Photo shoot");
  const [gpsError, setGpsError] = useState<string | null>(null);
  const watchId = useRef<number | null>(null);
  const tick = useRef<number | null>(null);
  const first = useRef<GeolocationCoordinates | null>(null);
  const last = useRef<GeolocationCoordinates | null>(null);
  const startedAt = useRef(0);
  const wakeLock = useRef<{ release: () => Promise<void> } | null>(null);

  useEffect(
    () => () => {
      if (watchId.current !== null) navigator.geolocation.clearWatch(watchId.current);
      if (tick.current) window.clearInterval(tick.current);
      void wakeLock.current?.release();
    },
    [],
  );

  const lookup = async (c: GeolocationCoordinates | null) => {
    if (!c) return "";
    try {
      const r = await api<{ address: string | null }>(`/api/mileage/reverse-geocode?lat=${c.latitude}&lon=${c.longitude}`);
      return r.address ?? "";
    } catch {
      return "";
    }
  };

  async function start() {
    setGpsError(null);
    if (!("geolocation" in navigator)) return setGpsError("This browser can't share location.");
    setMiles(0);
    setSeconds(0);
    setFrom("");
    setTo("");
    first.current = null;
    last.current = null;
    startedAt.current = Date.now();
    setStatus("running");
    tick.current = window.setInterval(() => setSeconds(Math.floor((Date.now() - startedAt.current) / 1000)), 1000);
    try {
      // Keep the phone screen awake while tracking (where supported).
      const nav = navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> } };
      wakeLock.current = (await nav.wakeLock?.request("screen")) ?? null;
    } catch {
      /* optional */
    }
    watchId.current = navigator.geolocation.watchPosition(
      (pos) => {
        const c = pos.coords;
        if (c.accuracy > 100) return; // ignore very rough fixes
        if (!first.current) {
          first.current = c;
          void lookup(c).then((a) => a && setFrom((f) => f || a));
        }
        if (last.current) {
          const d = haversineMiles(last.current.latitude, last.current.longitude, c.latitude, c.longitude);
          if (d < 0.005) return; // GPS jitter
          if (d < 5) setMiles((m) => m + d);
        }
        last.current = c;
      },
      (err) => setGpsError(err.code === err.PERMISSION_DENIED ? "Location permission was denied." : err.message),
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 },
    );
  }

  async function stop() {
    if (watchId.current !== null) navigator.geolocation.clearWatch(watchId.current);
    if (tick.current) window.clearInterval(tick.current);
    watchId.current = null;
    tick.current = null;
    void wakeLock.current?.release();
    wakeLock.current = null;
    setStatus("stopped");
    const end = await lookup(last.current);
    if (end) setTo(end);
  }

  async function save() {
    try {
      await onSave({
        mode: "live",
        trip_date: today(),
        miles: miles.toFixed(2),
        from_address: from || "Start location",
        to_address: to || "End location",
        purpose,
      });
      setStatus("idle");
      setMiles(0);
      setSeconds(0);
    } catch (e) {
      onError((e as Error).message);
    }
  }

  const mm = String(Math.floor(seconds / 60)).padStart(2, "0");
  const ss = String(seconds % 60).padStart(2, "0");
  return (
    <div className="mt-live">
      <div className="mt-live-readout">
        <div className={`mt-state ${status}`}>{status === "idle" ? "Ready" : status === "running" ? "Tracking" : "Stopped"}</div>
        <div className="mt-live-mi">
          {miles.toFixed(2)} <span>mi</span>
        </div>
        <div className="muted">{mm}:{ss} elapsed</div>
      </div>
      {status === "idle" && (
        <button type="button" className="mt-start" onClick={start}>
          ▶ Start trip
        </button>
      )}
      {status === "running" && (
        <button type="button" className="mt-stop" onClick={stop}>
          ■ Stop trip
        </button>
      )}
      {status === "stopped" && (
        <div className="stack mt-live-save">
          <div className="grid2">
            <label>
              From
              <input value={from} onChange={(e) => setFrom(e.target.value)} placeholder="Start location" />
            </label>
            <label>
              To
              <input value={to} onChange={(e) => setTo(e.target.value)} placeholder="End location" />
            </label>
            <label>
              Purpose
              <PurposeSelect value={purpose} onChange={setPurpose} />
            </label>
            <label>
              Miles
              <input type="number" step="0.01" min={0} value={miles.toFixed(2)} onChange={(e) => setMiles(Number(e.target.value) || 0)} />
            </label>
          </div>
          <div className="row">
            <button type="button" onClick={save}>
              Save trip
            </button>
            <button type="button" className="secondary" onClick={() => setStatus("idle")}>
              Discard
            </button>
          </div>
        </div>
      )}
      {gpsError && <div className="alert alert-error">{gpsError}</div>}
      <p className="muted mt-small">
        Keep this page open while you drive. Phones pause web pages in the background, so hands-free background tracking
        needs a native app. Completed appointments are logged automatically either way.
      </p>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Address to address                                                  */
/* ------------------------------------------------------------------ */
function RouteCalc({
  home,
  onSave,
  onError,
}: {
  home: string | null;
  onSave: (t: Partial<TripForm> & { mode: Tab }) => Promise<void>;
  onError: (m: string) => void;
}) {
  const [f, setF] = useState<TripForm>({ ...emptyForm(), from_address: home ?? "" });
  const [roundTrip, setRoundTrip] = useState(true);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ miles: number; minutes: number; provider: string; source?: "google" | "osrm" | "default" | "same_address"; assumed?: boolean; label?: string; title?: string } | null>(null);

  async function calc() {
    setBusy(true);
    setResult(null);
    try {
      const r = await api<{ miles: number; minutes: number; provider: string; source?: "google" | "osrm" | "default" | "same_address"; assumed?: boolean }>("/api/mileage/distance", {
        method: "POST",
        body: JSON.stringify({ from: f.from_address, to: f.to_address, round_trip: roundTrip }),
      });
      setResult(r);
      setF((x) => ({ ...x, miles: r.miles.toFixed(2) }));
    } catch (e) {
      onError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack">
      <div className="grid2">
        <label>
          From
          <input value={f.from_address} onChange={(e) => setF({ ...f, from_address: e.target.value })} placeholder="Start address" />
        </label>
        <label>
          To
          <input value={f.to_address} onChange={(e) => setF({ ...f, to_address: e.target.value })} placeholder="Shoot address" />
        </label>
        <label>
          Date
          <input type="date" value={f.trip_date} onChange={(e) => setF({ ...f, trip_date: e.target.value })} />
        </label>
        <label>
          Purpose
          <PurposeSelect value={f.purpose} onChange={(v) => setF({ ...f, purpose: v })} />
        </label>
      </div>
      <label className="mt-check">
        <input type="checkbox" checked={roundTrip} onChange={(e) => setRoundTrip(e.target.checked)} /> Round trip (drive back
        included)
      </label>
      <div className="row">
        <button type="button" className="secondary" onClick={calc} disabled={busy || !f.from_address || !f.to_address}>
          {busy ? "Measuring…" : "Calculate driving miles"}
        </button>
        {result && (
          <span>
            <strong className="teal">{fmtMi(result.miles, 2)} mi</strong>
            <span className="muted">
              {" "}
              ·{" "}
              <TravelEstimateLabel
                minutes={result.minutes}
                source={result.source ?? (result.provider === "google" ? "google" : "osrm")}
                assumed={result.assumed}
              />
              {roundTrip ? " (round trip)" : ""}
            </span>
          </span>
        )}
      </div>
      {result && (
        <div className="row">
          <button
            type="button"
            onClick={async () => {
              try {
                await onSave({ ...f, mode: "address" });
                setResult(null);
                setF({ ...emptyForm(), from_address: home ?? "" });
              } catch (e) {
                onError((e as Error).message);
              }
            }}
          >
            Save trip
          </button>
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Manual entry                                                        */
/* ------------------------------------------------------------------ */
function ManualEntry({
  onSave,
  onError,
}: {
  onSave: (t: Partial<TripForm> & { mode: Tab }) => Promise<void>;
  onError: (m: string) => void;
}) {
  const [f, setF] = useState<TripForm>(emptyForm());
  return (
    <form
      className="stack"
      onSubmit={async (e) => {
        e.preventDefault();
        try {
          await onSave({ ...f, mode: "manual" });
          setF(emptyForm());
        } catch (err) {
          onError((err as Error).message);
        }
      }}
    >
      <TripFields f={f} setF={setF} />
      <div className="row">
        <button type="submit">Save trip</button>
      </div>
    </form>
  );
}

function TripFields({ f, setF }: { f: TripForm; setF: (f: TripForm) => void }) {
  return (
    <div className="grid2">
      <label>
        Date
        <input type="date" required value={f.trip_date} onChange={(e) => setF({ ...f, trip_date: e.target.value })} />
      </label>
      <label>
        Miles
        <input type="number" required min={0} max={5000} step="0.01" value={f.miles} onChange={(e) => setF({ ...f, miles: e.target.value })} />
      </label>
      <label>
        From
        <input value={f.from_address} onChange={(e) => setF({ ...f, from_address: e.target.value })} placeholder="Start address" />
      </label>
      <label>
        To
        <input value={f.to_address} onChange={(e) => setF({ ...f, to_address: e.target.value })} placeholder="Destination" />
      </label>
      <label>
        Purpose
        <PurposeSelect value={f.purpose} onChange={(v) => setF({ ...f, purpose: v })} />
      </label>
      <label>
        Notes
        <input value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} placeholder="Optional" />
      </label>
    </div>
  );
}

function EditDialog({
  trip,
  onClose,
  onSaved,
  onError,
}: {
  trip: Trip;
  onClose: () => void;
  onSaved: () => void;
  onError: (m: string) => void;
}) {
  const [f, setF] = useState<TripForm>({
    trip_date: trip.trip_date,
    miles: String(trip.miles),
    from_address: trip.from_address ?? "",
    to_address: trip.to_address ?? "",
    purpose: trip.purpose,
    notes: trip.notes ?? "",
  });
  return (
    <div className="mt-modal" role="dialog" aria-modal="true" aria-label="Edit trip" onClick={onClose}>
      <form
        className="card stack"
        onClick={(e) => e.stopPropagation()}
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            await api(`/api/mileage/trips/${trip.id}`, {
              method: "PATCH",
              body: JSON.stringify({ ...f, miles: Number(f.miles) }),
            });
            onSaved();
          } catch (err) {
            onError((err as Error).message);
          }
        }}
      >
        <h2 style={{ margin: 0 }}>Edit trip</h2>
        {trip.mode === "auto" && (
          <p className="muted mt-small">Logged automatically from “{trip.appointment_title}”. Once you save, auto-sync leaves this trip as you set it.</p>
        )}
        <TripFields f={f} setF={setF} />
        <div className="row">
          <button type="submit">Save trip</button>
          <button type="button" className="secondary" onClick={onClose}>
            Cancel
          </button>
        </div>
      </form>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Settings                                                            */
/* ------------------------------------------------------------------ */
function SettingsPanel({
  settings,
  onSaved,
  onError,
}: {
  settings: PublicSettings;
  onSaved: (s: PublicSettings) => void;
  onError: (m: string) => void;
}) {
  const [home, setHome] = useState(settings.home_address ?? "");
  const [ics, setIcs] = useState("");
  const [rate, setRate] = useState(String(settings.rate_per_mile));
  const [rateLabel, setRateLabel] = useState(settings.rate_label);
  const [tz, setTz] = useState(settings.timezone);
  const [lookback, setLookback] = useState(String(settings.lookback_days));
  const [auto, setAuto] = useState(settings.auto_log);

  async function save(extra: Record<string, unknown> = {}) {
    try {
      const r = await api<{ settings: PublicSettings }>("/api/mileage/settings", {
        method: "PUT",
        body: JSON.stringify({
          home_address: home,
          rate_per_mile: Number(rate),
          rate_label: rateLabel,
          timezone: tz,
          lookback_days: Number(lookback),
          auto_log: auto,
          ...(ics.trim() ? { calendar_ics_url: ics.trim() } : {}),
          ...extra,
        }),
      });
      setIcs("");
      onSaved(r.settings);
    } catch (e) {
      onError((e as Error).message);
    }
  }

  return (
    <details className="card mt-settings" open={!settings.home_address || !settings.calendar_connected}>
      <summary>Auto-log settings</summary>
      <div className="grid2" style={{ marginTop: 12 }}>
        <label>
          Home base address (where each shoot day starts and ends)
          <input value={home} onChange={(e) => setHome(e.target.value)} placeholder="Street, city, state ZIP" />
        </label>
        <label>
          Shoot calendar feed (secret iCal address)
          <input
            value={ics}
            onChange={(e) => setIcs(e.target.value)}
            placeholder={settings.calendar_connected ? `Connected: ${settings.calendar_hint}` : "https://calendar.google.com/calendar/ical/…/basic.ics"}
          />
        </label>
        <label>
          Deduction rate
          <select value={rateLabel === IRS_STANDARD ? IRS_STANDARD : "custom"} onChange={(e) => setRateLabel(e.target.value === IRS_STANDARD ? IRS_STANDARD : "Custom rate")}>
            <option value={IRS_STANDARD}>IRS standard rate on each trip date</option>
            <option value="custom">Custom fixed rate</option>
          </select>
        </label>
        {rateLabel !== IRS_STANDARD && (
          <label>
            Custom rate per mile ($)
            <input type="number" step="0.001" min={0} max={5} value={rate} onChange={(e) => setRate(e.target.value)} />
          </label>
        )}
        <label>
          Time zone
          <input value={tz} onChange={(e) => setTz(e.target.value)} />
        </label>
        <label>
          Look back (days)
          <input type="number" min={1} max={366} value={lookback} onChange={(e) => setLookback(e.target.value)} />
        </label>
      </div>
      <label className="mt-check">
        <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} /> Log a trip for every completed
        appointment automatically
      </label>
      <p className="muted mt-small">
        Google Calendar: Settings → your shoot calendar → “Secret address in iCal format”. Appointments with a street address
        in the Location field are logged after they end: home → shoot(s) → home, chained per day. Distances:{" "}
        {settings.maps_provider === "google" ? "Google Maps Routes" : "OpenStreetMap (free; add a Google Maps key for Google distances)"}.
      </p>
      <div className="row">
        <button type="button" onClick={() => save()}>
          Save settings
        </button>
        {settings.calendar_connected && (
          <button type="button" className="secondary" onClick={() => save({ calendar_ics_url: "" })}>
            Disconnect calendar
          </button>
        )}
      </div>
    </details>
  );
}
