import { z } from "zod";
import { denyResponse, requireAdminOrInternal } from "@/lib/access";
import { getSession } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { listTrips, TRIP_COLUMNS } from "@/lib/mileage/data";
const NO_STORE = { "Cache-Control": "no-store, no-cache, must-revalidate" };

/** GET /api/mileage/trips?year=2026  -> { trips } (admin) */
export async function GET(request: Request) {
  const decision = await requireAdminOrInternal(request);
  if (!decision.allowed) return denyResponse(decision);
  const year = Number(new URL(request.url).searchParams.get("year")) || undefined;
  return Response.json({ trips: await listTrips(year) }, { headers: NO_STORE });
}

const tripInput = z.object({
  trip_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  miles: z.coerce.number().min(0).max(5000),
  from_address: z.string().trim().max(500).optional().nullable(),
  to_address: z.string().trim().max(500).optional().nullable(),
  purpose: z.string().trim().min(1).max(120).default("Photo shoot"),
  notes: z.string().trim().max(2000).optional().nullable(),
  mode: z.enum(["live", "address", "manual"]).default("manual"),
});

/** POST /api/mileage/trips  (manual, address-to-address or live GPS trip) */
export async function POST(request: Request) {
  const decision = await requireAdminOrInternal(request);
  if (!decision.allowed) return denyResponse(decision);
  const parsed = tripInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: "Invalid trip", issues: parsed.error.flatten().fieldErrors }, { status: 422 });
  }
  const session = await getSession();
  const db = createAdminClient();
  const { data, error } = await db
    .from("mileage_trips")
    .insert({ ...parsed.data, source: parsed.data.mode, created_by: session?.userId ?? null, edited: true })
    .select(TRIP_COLUMNS)
    .single();
  if (error) return Response.json({ error: error.message }, { status: 500 });
  return Response.json({ trip: { ...data, miles: Number(data.miles) } }, { status: 201 });
}
