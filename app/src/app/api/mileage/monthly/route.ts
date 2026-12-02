import { denyResponse, requireAdminOrInternal } from "@/lib/access";
import { getMonthlyMileage, getSettings } from "@/lib/mileage/data";
import { rateFor } from "@/lib/mileage/types";
const NO_STORE = { "Cache-Control": "no-store, no-cache, must-revalidate" };

/**
 * GET /api/mileage/monthly?year=2026
 * Handoff 6 for the Business Activity Overview (Aileen's A4 dashboard).
 * Signed-in admin, or server-to-server with x-internal-secret.
 * -> { year, rate_basis, months: [{ month: "2026-01", miles, rate, deduction }], total_miles, deduction }
 * rate_basis "IRS standard" = IRS rate in effect each month (2026: 72.5¢ Jan–Jun, 76¢ Jul–Dec).
 * Inside the app, import getMonthlyMileage() from "@/lib/mileage/data" instead.
 */
export async function GET(request: Request) {
  const decision = await requireAdminOrInternal(request);
  if (!decision.allowed) return denyResponse(decision);
  const year = Number(new URL(request.url).searchParams.get("year")) || new Date().getFullYear();
  const [months, settings] = await Promise.all([getMonthlyMileage({ year }), getSettings()]);
  const total = Math.round(months.reduce((s, m) => s + m.miles, 0) * 10) / 10;
  const withRates = months.map((m) => {
    const rate = rateFor(`${m.month}-15`, settings);
    return { ...m, rate, deduction: Math.round(m.miles * rate * 100) / 100 };
  });
  return Response.json({
    year,
    rate_basis: settings.rate_label,
    months: withRates,
    total_miles: total,
    deduction: Math.round(withRates.reduce((s, m) => s + m.deduction, 0) * 100) / 100,
  }, { headers: NO_STORE });
}
