import { formatTime12 } from "@/lib/time12";
import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * A4 BUSINESS DASHBOARD
 * One summary for the dashboard home. All dates are in the business time
 * zone (Eastern) so "today" and "this month" match Javier's calendar.
 * Admin-only callers (see /api/dashboard/summary).
 */

const TZ = "America/New_York";

/** Offset (minutes) of the zone at a given instant, e.g. -300 for EST. */
function tzOffsetMinutes(at: Date): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: TZ,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(at);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return Math.round((asUtc - at.getTime()) / 60000);
}

/** UTC instant of local midnight on y-m-d in the business zone. */
function zonedMidnight(y: number, m: number, d: number): Date {
  const guess = new Date(Date.UTC(y, m - 1, d));
  const off = tzOffsetMinutes(guess);
  const first = new Date(guess.getTime() - off * 60000);
  const off2 = tzOffsetMinutes(first);
  return off2 === off ? first : new Date(guess.getTime() - off2 * 60000);
}

function zonedToday(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" })
    .format(now)
    .split("-")
    .map(Number);
  return { y: parts[0], m: parts[1], d: parts[2] };
}

const ymd = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
const addMonths = (y: number, m: number, n: number) => {
  const t = y * 12 + (m - 1) + n;
  return { y: Math.floor(t / 12), m: (t % 12) + 1 };
};
const monthLabel = (y: number, m: number, style: "long" | "short" = "short") =>
  new Intl.DateTimeFormat("en-US", { month: style, timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, 1)));

export interface MonthStat {
  key: string; // YYYY-MM
  label: string; // Dec
  bookings: number;
  revenue_cents: number;
  miles: number;
}

export interface DashboardSummary {
  generated_at: string;
  today: string;
  month: MonthStat & { long_label: string };
  last_month: MonthStat;
  months: MonthStat[]; // last 6, oldest first
  receivables: {
    owed_cents: number;
    open_count: number;
    overdue_cents: number;
    overdue_count: number;
    collected_month_cents: number;
    top: { id: string; number: string; customer: string; balance_cents: number; due_date: string | null; days_overdue: number }[];
  };
  pipeline: { status: string; label: string; count: number }[];
  delivery: {
    awaiting_upload: number; // shoots done, no photos yet
    uploaded: number; // photos in, not invoiced
    locked: number; // waiting on payment
    ready: number; // unlocked, client hasn't downloaded
    downloaded: number; // delivered this month
  };
  upcoming: {
    today_count: number;
    week_count: number;
    items: { id: string; when: string; starts_at: string; all_day: boolean; title: string; service: string | null; customer: string | null; address: string | null; status: string }[];
  };
  intake_new: number;
}

const PIPELINE: [string, string][] = [
  ["booked", "Booked"],
  ["shot", "Shot"],
  ["uploaded", "Uploaded"],
  ["invoiced", "Invoiced"],
  ["paid", "Paid"],
  ["delivered", "Delivered"],
];

export async function getDashboardSummary(now = new Date()): Promise<DashboardSummary> {
  const db = createAdminClient();
  const t = zonedToday(now);
  const todayStr = ymd(t.y, t.m, t.d);
  const todayStart = zonedMidnight(t.y, t.m, t.d);
  const tomorrow = new Date(Date.UTC(t.y, t.m - 1, t.d + 1));
  const todayEnd = zonedMidnight(tomorrow.getUTCFullYear(), tomorrow.getUTCMonth() + 1, tomorrow.getUTCDate());
  const weekEnd = new Date(todayStart.getTime() + 7 * 86400000);

  // Six month windows, oldest first, ending with this month.
  const windows = Array.from({ length: 6 }, (_, i) => {
    const a = addMonths(t.y, t.m, i - 5);
    const b = addMonths(a.y, a.m, 1);
    return {
      key: `${a.y}-${String(a.m).padStart(2, "0")}`,
      label: monthLabel(a.y, a.m),
      start: zonedMidnight(a.y, a.m, 1),
      end: zonedMidnight(b.y, b.m, 1),
      startDate: ymd(a.y, a.m, 1),
      endDate: ymd(b.y, b.m, 1),
    };
  });
  const from = windows[0];
  const thisMonth = windows[5];

  const [appts, pays, trips, balances, projects, galleries, readyQueue, upcoming, intake] = await Promise.all([
    db
      .from("appointments")
      .select("starts_at")
      .eq("is_demo", false)
      .neq("status", "cancelled")
      .gte("starts_at", from.start.toISOString())
      .lt("starts_at", thisMonth.end.toISOString()),
    db
      .from("payments")
      .select("amount_cents, created_at, invoices!inner(is_demo)")
      .eq("status", "succeeded")
      .eq("invoices.is_demo", false)
      .gte("created_at", from.start.toISOString())
      .lt("created_at", thisMonth.end.toISOString()),
    db
      .from("mileage_trips")
      .select("miles, trip_date")
      .eq("is_demo", false)
      .is("deleted_at", null)
      .gte("trip_date", from.startDate)
      .lt("trip_date", thisMonth.endDate),
    db.from("invoice_balances").select("invoice_id, balance_cents").gt("balance_cents", 0),
    db.from("projects").select("status").eq("is_demo", false),
    db.from("galleries").select("delivery_status, released_at, first_downloaded_at, project_id").eq("is_demo", false),
    db
      .from("appointments")
      .select("id", { count: "exact", head: true })
      .eq("is_demo", false)
      .eq("ready_for_upload", true)
      .neq("status", "cancelled"),
    db
      .from("appointments")
      .select("id, title, service_name, starts_at, all_day, address, status, customer:customers(full_name)")
      .eq("is_demo", false)
      .neq("status", "cancelled")
      .gte("starts_at", todayStart.toISOString())
      .lt("starts_at", weekEnd.toISOString())
      .order("starts_at")
      .limit(50),
    db
      .from("intake_submissions")
      .select("id", { count: "exact", head: true })
      .eq("is_demo", false)
      .gte("created_at", new Date(todayStart.getTime() - 7 * 86400000).toISOString()),
  ]);
  for (const r of [appts, pays, trips, balances, projects, galleries, upcoming]) if (r.error) throw r.error;

  // Monthly series
  const months: MonthStat[] = windows.map((w) => ({ key: w.key, label: w.label, bookings: 0, revenue_cents: 0, miles: 0 }));
  const idxByTime = (iso: string) => {
    const ms = new Date(iso).getTime();
    return windows.findIndex((w) => ms >= w.start.getTime() && ms < w.end.getTime());
  };
  for (const a of appts.data ?? []) {
    const i = idxByTime(a.starts_at);
    if (i >= 0) months[i].bookings += 1;
  }
  for (const p of pays.data ?? []) {
    const i = idxByTime(p.created_at);
    if (i >= 0) months[i].revenue_cents += p.amount_cents ?? 0;
  }
  for (const tr of trips.data ?? []) {
    const i = windows.findIndex((w) => tr.trip_date >= w.startDate && tr.trip_date < w.endDate);
    if (i >= 0) months[i].miles += Number(tr.miles) || 0;
  }
  for (const m of months) m.miles = Math.round(m.miles * 10) / 10;

  // Receivables: sent / partially paid invoices with money still owed
  const owedIds = (balances.data ?? []).map((b) => b.invoice_id);
  const balanceById = new Map((balances.data ?? []).map((b) => [b.invoice_id, b.balance_cents as number]));
  const { data: openInvoices, error: invErr } = owedIds.length
    ? await db
        .from("invoices")
        .select("id, number, due_date, status, customer:customers(full_name)")
        .eq("is_demo", false)
        .in("id", owedIds)
        .in("status", ["sent", "partially_paid"])
    : { data: [], error: null };
  if (invErr) throw invErr;
  const open = (openInvoices ?? []).map((i) => {
    const c = i.customer as { full_name?: string } | { full_name?: string }[] | null;
    const customer = (Array.isArray(c) ? c[0]?.full_name : c?.full_name) ?? "—";
    const due = i.due_date as string | null;
    const daysOverdue = due && due < todayStr ? Math.round((Date.parse(todayStr) - Date.parse(due)) / 86400000) : 0;
    return { id: i.id as string, number: i.number as string, customer, balance_cents: balanceById.get(i.id) ?? 0, due_date: due, days_overdue: daysOverdue };
  });
  open.sort((a, b) => b.days_overdue - a.days_overdue || (a.due_date ?? "9").localeCompare(b.due_date ?? "9"));
  const overdue = open.filter((o) => o.days_overdue > 0);

  // Pipeline
  const counts = new Map<string, number>();
  for (const p of projects.data ?? []) counts.set(p.status, (counts.get(p.status) ?? 0) + 1);

  // Delivery
  const monthStartMs = thisMonth.start.getTime();
  const delivery = { awaiting_upload: readyQueue.count ?? 0, uploaded: 0, locked: 0, ready: 0, downloaded: 0 };
  for (const g of galleries.data ?? []) {
    if (g.delivery_status === "uploaded") delivery.uploaded += 1;
    else if (g.delivery_status === "locked") delivery.locked += 1;
    else if (g.delivery_status === "released") delivery.ready += 1;
    else if (g.delivery_status === "downloaded" && g.first_downloaded_at && new Date(g.first_downloaded_at).getTime() >= monthStartMs)
      delivery.downloaded += 1;
  }

  // Upcoming shoots (next 7 days)
  const fmtWhen = (iso: string, allDay: boolean) => {
    const day = new Intl.DateTimeFormat("en-US", {
      timeZone: TZ,
      weekday: "short",
      month: "short",
      day: "numeric",
    }).format(new Date(iso));
    return allDay ? day : `${day}, ${formatTime12(iso, TZ)}`;
  };
  const items = (upcoming.data ?? []).map((a) => {
    const c = a.customer as { full_name?: string } | { full_name?: string }[] | null;
    return {
      id: a.id as string,
      starts_at: a.starts_at as string,
      all_day: Boolean(a.all_day),
      when: fmtWhen(a.starts_at as string, Boolean(a.all_day)) + (a.all_day ? " · all day" : ""),
      title: a.title as string,
      service: (a.service_name as string | null) ?? null,
      customer: (Array.isArray(c) ? c[0]?.full_name : c?.full_name) ?? null,
      address: (a.address as string | null) ?? null,
      status: a.status as string,
    };
  });
  const todayCount = items.filter((i) => {
    const ms = new Date(i.starts_at).getTime();
    return ms >= todayStart.getTime() && ms < todayEnd.getTime();
  }).length;

  const cur = months[5];
  return {
    generated_at: now.toISOString(),
    today: todayStr,
    month: { ...cur, long_label: monthLabel(t.y, t.m, "long") },
    last_month: months[4],
    months,
    receivables: {
      owed_cents: open.reduce((n, o) => n + o.balance_cents, 0),
      open_count: open.length,
      overdue_cents: overdue.reduce((n, o) => n + o.balance_cents, 0),
      overdue_count: overdue.length,
      collected_month_cents: cur.revenue_cents,
      top: open.slice(0, 5),
    },
    pipeline: PIPELINE.map(([status, label]) => ({ status, label, count: counts.get(status) ?? 0 })),
    delivery,
    upcoming: { today_count: todayCount, week_count: items.length, items: items.slice(0, 6) },
    intake_new: intake.error ? 0 : intake.count ?? 0,
  };
}
