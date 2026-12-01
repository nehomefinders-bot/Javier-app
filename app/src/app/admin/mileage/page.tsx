import { AppShell } from "@/components/AppShell";
import { requireAdmin } from "@/lib/auth";
import { getMonthlyMileage, getSettings, listTrips, toPublicSettings } from "@/lib/mileage/data";
import { MileageTracker } from "./MileageTracker";
import { publicCalendarConfig } from "@/lib/calendar/config";
import { TEMP_BADGE_TEXT } from "@/lib/calendar/types";
import "../appointments/appointments.css";
import "./mileage.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Mileage Tracker – Javier Rosa Photography" };

/** P8 Mileage Tracker. Admin only (requireAdmin + admin layout). */
export default async function MileagePage() {
  const session = await requireAdmin();
  const year = new Date().getFullYear();
  const [trips, settings, monthly] = await Promise.all([
    listTrips(year),
    getSettings(),
    getMonthlyMileage({ year }),
  ]);

  return (
    <AppShell active="mileage" email={session.email}>
      <CalendarNote />
      <MileageTracker
        year={year}
        initialTrips={trips}
        initialSettings={toPublicSettings(settings)}
        initialMonthly={monthly}
      />
    </AppShell>
  );
}

/** Where auto-logged trips come from (TEMP calendar until Javier's own is connected). */
function CalendarNote() {
  const c = publicCalendarConfig();
  return (
    <div className="ap" style={{ marginBottom: 12, display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
      {c.temp && (
        <span className="ap-temp">
          <b>TEMP</b> {TEMP_BADGE_TEXT}
        </span>
      )}
      <span className="muted" style={{ fontSize: 12.5 }}>
        {c.mode === "off"
          ? "Google Calendar not connected yet – auto-log uses completed appointments and the calendar feed in Settings."
          : "Auto-log reads completed appointments synced with Google Calendar (Appointments page)."}{" "}
        <a href="/admin/appointments">Appointments</a>
      </span>
    </div>
  );
}
