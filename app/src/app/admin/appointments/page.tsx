import { AppShell } from "@/components/AppShell";
import { requireAdmin } from "@/lib/auth";
import { listAppointments } from "@/lib/calendar/appointments";
import { listBlocks } from "@/lib/calendar/blocks";
import { publicCalendarConfig } from "@/lib/calendar/config";
import { getLastCalendarSync } from "@/lib/calendar/sync";
import { getSettings as getMileageSettings } from "@/lib/mileage/data";
import { AppointmentsBoard } from "./AppointmentsBoard";
import "../mileage/mileage.css";
import "./appointments.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Appointments – Javier Rosa Photography" };

/** P5/P6 Appointments + Google Calendar sync. Admin only. */
export default async function AppointmentsPage() {
  const session = await requireAdmin();
  const now = Date.now();
  const range = { from: new Date(now - 30 * 86400000), to: new Date(now + 365 * 86400000) };
  const [appointments, blocks, last, mileage] = await Promise.all([
    listAppointments(range),
    listBlocks(range),
    getLastCalendarSync(),
    getMileageSettings(),
  ]);
  return (
    <AppShell active="appointments" email={session.email}>
      <AppointmentsBoard initial={appointments} initialBlocks={blocks} config={publicCalendarConfig()} initialLast={last} homeAddress={mileage.home_address} />
    </AppShell>
  );
}
