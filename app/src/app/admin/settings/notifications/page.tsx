import { AppShell } from "@/components/AppShell";
import { requireAdmin } from "@/lib/auth";
import { resendConfigured, emailFromAddress } from "@/lib/email/send";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSchedulingSettings } from "@/lib/scheduling/settings";
import { SettingsTabs } from "../SettingsTabs";
import { saveNotifications } from "./actions";
import "../scheduling/scheduling.css";
import { formatTime12 } from "@/lib/time12";

export const dynamic = "force-dynamic";
export const metadata = { title: "Notifications – Javier Rosa Photography" };

export default async function NotificationsPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; error?: string }>;
}) {
  const session = await requireAdmin();
  const { saved, error } = await searchParams;
  const [settings, log] = await Promise.all([
    getSchedulingSettings(),
    (async () => {
      const db = createAdminClient();
      const { data } = await db
        .from("email_log")
        .select("id, kind, to_email, status, error, created_at")
        .order("created_at", { ascending: false })
        .limit(15);
      return data ?? [];
    })(),
  ]);
  const keyOn = resendConfigured();
  const from = emailFromAddress();

  return (
    <AppShell active="settings" email={session.email}>
      <div className="hero">
        <div>
          <h1>Notifications</h1>
          <p>Where new booking notices go, and whether an online time slot is confirmed automatically or waits for your approval.</p>
        </div>
      </div>
      <SettingsTabs active="notifications" />

      {error && <p className="alert alert-error">{error}</p>}
      {saved && <p className="alert alert-ok">Notification settings saved.</p>}

      <form action={saveNotifications} className="sch-form">
        <section className="card sch-card">
          <h2>Admin notification email</h2>
          <p className="sch-help">
            New booking requests and confirmed online bookings are emailed here, and this address is used as the
            reply-to on customer emails. You can change this later.
          </p>
          <div className="sch-grid">
            <label>
              Notification email
              <input type="email" name="notification_email" required maxLength={320} defaultValue={settings.notification_email} />
            </label>
          </div>
        </section>

        <section className="card sch-card">
          <h2>Online bookings</h2>
          <p className="sch-help">
            When this is off (the default), a customer who picks a time creates a request you review on the
            Appointments page. The customer is told the request was received, not that it is confirmed. Turn it on
            only if you want those times confirmed automatically.
          </p>
          <label className="sch-check">
            <input type="checkbox" name="auto_confirm_online_bookings" defaultChecked={settings.auto_confirm_online_bookings} />
            Auto-confirm online bookings
          </label>
        </section>

        <section className="card sch-card">
          <h2>Email delivery</h2>
          <p className="sch-help">
            Resend API key: <strong>{keyOn ? "configured" : "not configured"}</strong>
            {keyOn
              ? ". Booking emails will be sent with this key."
              : ". Until a key is set, bookings still save and emails are marked “not sent (no key).”"}
            {" "}
            From address: {from}. The onboarding@resend.dev address can only deliver to the Resend account owner
            until a domain is verified.
          </p>
          {log.length > 0 && (
            <div>
              <p className="sch-help">Recent booking emails</p>
              <ul className="muted" style={{ paddingLeft: "1.1rem" }}>
                {log.map((row) => (
                  <li key={row.id}>
                    {new Date(row.created_at).toLocaleDateString("en-US", { timeZone: "America/New_York", dateStyle: "medium" })}, {formatTime12(row.created_at)} Eastern —{" "}
                    {row.kind.replace("_", " ")} to {row.to_email}: {row.status}
                    {row.status === "failed" && row.error ? ` (${row.error})` : ""}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        <div className="sch-actions">
          <button type="submit">Save notification settings</button>
        </div>
      </form>
    </AppShell>
  );
}
