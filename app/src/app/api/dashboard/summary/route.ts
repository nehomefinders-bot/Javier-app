import { getSession } from "@/lib/auth";
import { getDashboardSummary } from "@/lib/dashboard";

export const dynamic = "force-dynamic";

/**
 * GET /api/dashboard/summary
 * A4: live numbers for the dashboard home (admin only).
 */
export async function GET() {
  const session = await getSession();
  if (!session) return Response.json({ error: "Not signed in" }, { status: 401 });
  if (session.profile.role !== "admin") return Response.json({ error: "Admins only" }, { status: 403 });
  try {
    const summary = await getDashboardSummary();
    return Response.json(summary, { headers: { "Cache-Control": "private, no-store" } });
  } catch (e) {
    console.error("dashboard summary failed", e);
    return Response.json({ error: "Could not load the dashboard" }, { status: 500 });
  }
}
