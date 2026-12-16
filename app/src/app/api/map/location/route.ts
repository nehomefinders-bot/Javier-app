import { adminOrResponse, errorResponse } from "@/lib/api-auth";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

/** Saves one opt-in location share from the Live Map "Share my location" button. Admin only. */
export async function POST(req: Request) {
  const auth = await adminOrResponse();
  if ("response" in auth) return auth.response;
  try {
    const body = (await req.json().catch(() => ({}))) as { lat?: unknown; lng?: unknown; accuracy?: unknown };
    const lat = Number(body.lat);
    const lng = Number(body.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
      return Response.json({ error: "Invalid coordinates" }, { status: 400 });
    }
    const accuracy = Number(body.accuracy);
    const db = createAdminClient();
    const { error } = await db.from("location_pings").insert({
      lat,
      lng,
      accuracy: Number.isFinite(accuracy) ? accuracy : null,
      created_by: auth.session.userId ?? null,
      is_demo: false,
    });
    if (error) return Response.json({ error: "Could not save location" }, { status: 500 });
    // Keep only the most recent real pings (last 200) so the table stays small.
    const { data: old } = await db.from("location_pings").select("id").eq("is_demo", false)
      .order("recorded_at", { ascending: false }).range(200, 400);
    if (old?.length) await db.from("location_pings").delete().in("id", old.map((r) => r.id));
    return Response.json({ ok: true, recorded_at: new Date().toISOString() });
  } catch (err) {
    return errorResponse(err);
  }
}
