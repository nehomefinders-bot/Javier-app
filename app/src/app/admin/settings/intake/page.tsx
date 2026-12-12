import { headers } from "next/headers";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { DemoBadge } from "@/components/DemoBadge";
import { CopyLink } from "@/components/CopyLink";
import { requireAdmin } from "@/lib/auth";
import { formatDuration } from "@/lib/job-time";
import { createClient } from "@/lib/supabase/server";
import "./intake.css";
import { SettingsTabs } from "../SettingsTabs";
import { setRequestStatus } from "./actions";
import { formatTime12 } from "@/lib/time12";

export const dynamic = "force-dynamic";
export const metadata = { title: "Booking form – Javier Rosa Photography" };

interface Row {
  id: string;
  created_at: string;
  status: "new" | "reviewed" | "archived";
  estimated_minutes: number | null;
  answers: {
    name?: string;
    partner_name?: string | null;
    email?: string;
    phone?: string | null;
    address?: string | null;
    services?: string[];
    event_date?: string | null;
    guest_count?: string | null;
    sqft?: number | null;
    bedrooms?: number | null;
    bathrooms?: number | null;
    preferred_dates?: string | null;
  };
  customer_id: string | null;
  project_id: string | null;
  is_demo?: boolean;
  services: { name: string } | null;
}

export default async function IntakeSettingsPage({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const session = await requireAdmin();
  const { show } = await searchParams;
  const supabase = await createClient();
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const origin = host ? `${h.get("x-forwarded-proto") ?? "https"}://${host}` : process.env.NEXT_PUBLIC_SITE_URL ?? "";
  const formUrl = `${origin}/start`;
  const embed = `<iframe src="${formUrl}?embed=1" style="width:100%;min-height:900px;border:0" title="Request a shoot"></iframe>`;

  let q = supabase
    .from("intake_submissions")
    .select("id, created_at, status, estimated_minutes, answers, customer_id, project_id, is_demo, services(name)")
    .order("created_at", { ascending: false })
    .limit(100);
  q = show === "archived" ? q.eq("status", "archived") : q.neq("status", "archived");
  const { data: rows } = await q.returns<Row[]>();
  const newCount = (rows ?? []).filter((r) => r.status === "new").length;

  return (
    <AppShell active="settings" email={session.email}>
      <div className="hero">
        <div>
          <h1>Booking form</h1>
          <p>Clients describe the job, see the estimated time, and their details fill into the app automatically.</p>
        </div>
      </div>
      <SettingsTabs active="intake" />

      <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 340px), 1fr))", marginBottom: 8 }}>
        <div className="card stack">
          <h2 style={{ margin: 0 }}>Share the form</h2>
          <div className="bf-share">
            <div className="stack bf-share-main">
              <p className="muted">Send this link to clients or put it on your website, social bio or email signature.</p>
              <CopyLink url={formUrl} />
              <a className="button secondary" href={formUrl} target="_blank" rel="noopener noreferrer">
                Open the form
              </a>
            </div>
            <a className="bf-preview" href="/start" target="_blank" rel="noopener noreferrer" aria-label="Open the booking form in a new tab">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/previews/booking-form-preview.png" alt="Preview of the public booking form" width={640} height={430} loading="lazy" />
            </a>
          </div>
        </div>
        <div className="card stack">
          <h2 style={{ margin: 0 }}>Embed on a website or GHL</h2>
          <p className="muted">Paste this into a GHL Custom Code / HTML element, or any website.</p>
          <CopyLink url={embed} />
          <p className="muted" style={{ fontSize: 12.5 }}>
            Services and job times come from <Link href="/admin/settings/services">Services &amp; job times</Link>.
          </p>
        </div>
      </div>

      <div className="row" style={{ justifyContent: "space-between" }}>
        <h2>
          Requests {newCount > 0 && <span className="badge booked">{newCount} new</span>}
        </h2>
        <Link href={show === "archived" ? "/admin/settings/intake" : "/admin/settings/intake?show=archived"}>
          {show === "archived" ? "← Back to open requests" : "View archived"}
        </Link>
      </div>
      {!rows?.length ? (
        <p className="muted">No requests yet. They appear here as soon as a client sends the form.</p>
      ) : (
        <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Received</th>
              <th>Client</th>
              <th>Service</th>
              <th>Where</th>
              <th>Est. time</th>
              <th>Date</th>
              <th>Status</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const a = r.answers ?? {};
              const size = [a.sqft ? `${Number(a.sqft).toLocaleString("en-US")} sq ft` : null, a.bedrooms ? `${a.bedrooms} bd` : null, a.bathrooms ? `${a.bathrooms} ba` : null]
                .filter(Boolean)
                .join(" · ");
              return (
                <tr key={r.id}>
                  <td>{new Date(r.created_at).toLocaleDateString("en-US", { timeZone: "America/New_York", dateStyle: "medium" })}, {formatTime12(r.created_at)}</td>
                  <td>
                    {r.customer_id ? <Link href={`/admin/customers/${r.customer_id}`}>{a.name}</Link> : a.name}
                    {a.partner_name ? ` & ${a.partner_name}` : ""}
                    <DemoBadge show={r.is_demo} />
                    <div className="muted" style={{ fontSize: 12 }}>{[a.email, a.phone].filter(Boolean).join(" · ")}</div>
                  </td>
                  <td>
                    {a.services?.length ? a.services.join(" + ") : r.services?.name ?? "—"}
                    {a.guest_count && <div className="muted" style={{ fontSize: 12 }}>{a.guest_count} guests</div>}
                  </td>
                  <td>
                    {r.project_id ? <Link href={`/admin/projects/${r.project_id}`}>{a.address || "Open project"}</Link> : a.address || "—"}
                    {size && <div className="muted" style={{ fontSize: 12 }}>{size}</div>}
                  </td>
                  <td>{r.estimated_minutes ? formatDuration(r.estimated_minutes) : "—"}</td>
                  <td>
                    {a.event_date
                      ? new Date(`${a.event_date}T12:00:00`).toLocaleDateString("en-US", { dateStyle: "medium" })
                      : a.preferred_dates ?? "—"}
                  </td>
                  <td>
                    <span className={`badge ${r.status === "new" ? "booked" : "draft"}`}>{r.status}</span>
                  </td>
                  <td>
                    <div className="row" style={{ gap: 4, flexWrap: "nowrap" }}>
                      {r.status === "new" && (
                        <form action={setRequestStatus.bind(null, r.id, "reviewed")}>
                          <button type="submit" className="secondary" style={{ padding: "5px 10px", fontSize: 12 }}>Mark reviewed</button>
                        </form>
                      )}
                      {r.status !== "archived" ? (
                        <form action={setRequestStatus.bind(null, r.id, "archived")}>
                          <button type="submit" className="link-danger" style={{ fontSize: 12 }}>Archive</button>
                        </form>
                      ) : (
                        <form action={setRequestStatus.bind(null, r.id, "reviewed")}>
                          <button type="submit" className="secondary" style={{ padding: "5px 10px", fontSize: 12 }}>Restore</button>
                        </form>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        </div>
      )}
    </AppShell>
  );
}
