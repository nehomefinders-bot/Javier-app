import { denyResponse, requireAdminOrInternal } from "@/lib/access";
import { getMonthlyMileage, getSettings } from "@/lib/mileage/data";

/**
 * GET /api/mileage/monthly?year=2026
 * Handoff 6 for the Business Activity Overview (Aileen's A4 dashboard).
 * Signed-in admin, or server-to-server with x-internal-secret.
 * -> { year, rate_per_mile, months: [{ month: "2026-01", miles }], total_miles, deduction }
 * Inside the app, import getMonthlyMileage() from "@/lib/mileage/data" instead.
 */
export async function GET(request: Request) {
  const decision = await requireAdminOrInternal(request);
  if (!decision.allowed) return denyResponse(decision);
  const year = Number(new URL(request.url).searchParams.get("year")) || new Date().getFullYear();
  const [months, settings] = await Promise.all([getMonthlyMileage({ year }), getSettings()]);
  const total = Math.round(months.reduce((s, m) => s + m.miles, 0) * 10) / 10;
  return Response.json({
    year,
    rate_per_mile: settings.rate_per_mile,
    months,
    total_miles: total,
    deduction: Math.round(total * settings.rate_per_mile * 100) / 100,
  });
}
