import { AppShell } from "@/components/AppShell";
import { requireAdmin } from "@/lib/auth";
import { getSettings as getMileageSettings } from "@/lib/mileage/data";
import { WEEKDAYS, getSchedulingSettings } from "@/lib/scheduling/settings";
import { getGoogleRoutesUsage } from "@/lib/travel/adapter";
import { SettingsTabs } from "../SettingsTabs";
import { TimePicker12 } from "@/components/TimePicker12";
import { saveScheduling } from "./actions";
import "./scheduling.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Scheduling – Javier Rosa Photography" };

export default async function SchedulingPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; error?: string }>;
}) {
  const session = await requireAdmin();
  const { saved, error } = await searchParams;
  const [settings, mileage, google] = await Promise.all([getSchedulingSettings(), getMileageSettings(), getGoogleRoutesUsage()]);
  const home = mileage.home_address?.trim() || null;

  return (
    <AppShell active="settings" email={session.email}>
      <div className="hero">
        <div>
          <h1>Scheduling</h1>
          <p>
            Business hours, days off, the gap between jobs, default travel time, and the travel radius.
            Recommended booking slots and the admin override check use these values
            instead of a hardcoded Monday–Saturday 9–5.
          </p>
        </div>
      </div>
      <SettingsTabs active="scheduling" />

      {error && <p className="alert alert-error">{error}</p>}
      {saved && <p className="alert alert-ok">Scheduling settings saved. New booking slot requests will use them right away.</p>}

      <form action={saveScheduling} className="sch-form">
        <section className="card sch-card">
          <h2>Business hours</h2>
          <p className="sch-help">Times are in the timezone below. Uncheck a day to close it. Days off (further down) close the calendar even if hours are set.</p>
          <div className="sch-grid" style={{ marginBottom: "1rem" }}>
            <label>
              Timezone
              <input name="timezone" defaultValue={settings.timezone} required maxLength={80} />
            </label>
            <label>
              Default buffer between jobs (minutes)
              <input name="buffer_minutes" type="number" min={0} max={1440} step={5} defaultValue={settings.buffer_minutes} required />
            </label>
            <label>
              Default travel time (minutes)
              <input name="default_travel_minutes" type="number" min={0} max={1440} step={5} defaultValue={settings.default_travel_minutes} required />
            </label>
            <label>
              Slot start interval (minutes)
              <input name="slot_interval_minutes" type="number" min={5} max={240} step={5} defaultValue={settings.slot_interval_minutes} required />
            </label>
            <label>
              Online booking window (days)
              <input name="online_booking_window_days" type="number" min={1} max={365} step={1} defaultValue={settings.online_booking_window_days} required />
            </label>
          </div>
          <p className="sch-help">
            The online booking window is how far ahead a customer can pick a date on the public form
            (default 60 days). The date picker, open-times list, and booking save all use the same window.
            Appointments you add yourself in the dashboard are not limited by it.
          </p>
          <p className="sch-help">
            The gap kept between two jobs is the greater of the default buffer and the driving time
            (or the default travel time when an address is missing or cannot be geocoded). The two
            numbers are not added together. Example: a 2:00–4:00 shoot with 1 hour of travel frees
            the next slot at 5:00; with 30 minutes of travel it is 4:30.
          </p>
          <div className="sch-hours">
            {WEEKDAYS.map((label, d) => {
              const hours = settings.hours[d];
              return (
                <div key={label} className="sch-day">
                  <label className="sch-check">
                    <input type="checkbox" name={`open_${d}`} defaultChecked={Boolean(hours)} />
                    {label}
                  </label>
                  <span className="muted">Open</span>
                  <TimePicker12 name={`start_${d}`} defaultValue={hours?.open ?? "09:00"} label={`${label} open`} />
                  <TimePicker12 name={`end_${d}`} defaultValue={hours?.close ?? "17:00"} label={`${label} close`} />
                </div>
              );
            })}
          </div>
        </section>

        <section className="card sch-card">
          <h2>Days off</h2>
          <p className="sch-help">Single dates or inclusive ranges. These days return no recommended slots and count as outside hours for the override check.</p>
          <input type="hidden" name="days_off" value={JSON.stringify(settings.days_off)} />
          <div className="sch-off">
            {settings.days_off.length === 0 && <span className="muted">No days off yet.</span>}
            {settings.days_off.map((r) => {
              const label = r.start === r.end ? r.start : `${r.start} to ${r.end}`;
              const key = `${r.start}:${r.end}`;
              return (
                <span key={key} className="sch-chip">
                  {label}
                  <button type="submit" name="remove_day_off" value={key} aria-label={`Remove ${label}`}>
                    Remove
                  </button>
                </span>
              );
            })}
          </div>
          <div className="sch-add">
            <label>
              Add a date or range start
              <input type="date" name="add_start" />
            </label>
            <label>
              Range end (optional)
              <input type="date" name="add_end" />
            </label>
            <button type="submit" className="secondary">Add day off</button>
          </div>
        </section>

        <section className="card sch-card">
          <h2>Maximum travel radius</h2>
          <p className="sch-help">
            Stored in miles. When an appointment address is farther than this from the mileage
            home base, the dashboard shows a warning — it does not block the booking.
            {home
              ? ` Home base is currently “${home}” (from Mileage settings).`
              : " No home address is set in Mileage settings yet, so the radius is stored but no warning can be shown until one is added."}
            {" "}
            <a href="/admin/mileage">Open Mileage settings</a>.
          </p>
          <div className="sch-grid">
            <label>
              Maximum travel radius (miles)
              <input
                name="max_travel_miles"
                type="number"
                min={0}
                step={0.1}
                defaultValue={settings.max_travel_miles ?? ""}
                placeholder="Leave blank if unset"
              />
            </label>
          </div>
        </section>

        <section className="card sch-card">
          <h2>Google Maps travel time</h2>
          <p className="sch-help">
            Drive times use the Google Routes API when a key is set and this toggle is on,
            then fall back to an OSRM estimate, then to the default travel time above.
            Results are cached for 30 days per address pair so the same trip is not requested twice.
            A daily cap (Eastern date) stops further Google calls to control cost; remaining
            lookups use OSRM. The key itself is never shown here.
          </p>
          <p className="sch-help">
            Google Maps API key:{" "}
            <strong>{google.keyConfigured ? "configured" : "not configured"}</strong>
            {google.keyConfigured
              ? ". The app will use it automatically."
              : ". Add GOOGLE_MAPS_API_KEY in Vercel when you are ready (see the setup notes in the handoff doc). Until then, travel times use OSRM or the default."}
            {" "}
            Today&apos;s Google Routes calls: {google.calls} of {google.cap} (resets at midnight Eastern).
          </p>
          <label className="sch-check" style={{ marginBottom: "0.8rem" }}>
            <input type="checkbox" name="use_google_maps" defaultChecked={settings.use_google_maps} />
            Use Google Maps for travel time
          </label>
          <div className="sch-grid">
            <label>
              Daily Google Routes cap
              <input
                name="google_routes_daily_cap"
                type="number"
                min={0}
                max={100000}
                step={1}
                defaultValue={settings.google_routes_daily_cap}
                required
              />
            </label>
          </div>
        </section>

        <div className="sch-actions">
          <button type="submit">Save scheduling settings</button>
        </div>
      </form>
    </AppShell>
  );
}
