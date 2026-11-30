import { AppShell } from "@/components/AppShell";
import { requireAdmin } from "@/lib/auth";
import { getMonthlyMileage, getSettings, listTrips, toPublicSettings } from "@/lib/mileage/data";
import { MileageTracker } from "./MileageTracker";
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
      <MileageTracker
        year={year}
        initialTrips={trips}
        initialSettings={toPublicSettings(settings)}
        initialMonthly={monthly}
      />
    </AppShell>
  );
}
