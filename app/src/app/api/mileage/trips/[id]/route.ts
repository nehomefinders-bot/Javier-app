import { z } from "zod";
import { denyResponse, requireAdminOrInternal } from "@/lib/access";
import { createAdminClient } from "@/lib/supabase/admin";
import { TRIP_COLUMNS } from "@/lib/mileage/data";

const patchInput = z.object({
  trip_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  miles: z.coerce.number().min(0).max(5000).optional(),
  from_address: z.string().trim().max(500).nullable().optional(),
  to_address: z.string().trim().max(500).nullable().optional(),
  purpose: z.string().trim().min(1).max(120).optional(),
  notes: z.string().trim().max(2000).nullable().optional(),
});

/** PATCH /api/mileage/trips/:id  - edit a trip. Auto-sync never overwrites it afterwards. */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const decision = await requireAdminOrInternal(request);
  if (!decision.allowed) return denyResponse(decision);
  const { id } = await params;
  const parsed = patchInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: "Invalid trip", issues: parsed.error.flatten().fieldErrors }, { status: 422 });
  }
  const db = createAdminClient();
  const { data, error } = await db
    .from("mileage_trips")
    .update({ ...parsed.data, edited: true, needs_review: false, review_reason: null })
    .eq("id", id)
    .is("deleted_at", null)
    .select(TRIP_COLUMNS)
    .maybeSingle();
  if (error) return Response.json({ error: error.message }, { status: 500 });
  if (!data) return Response.json({ error: "Not found" }, { status: 404 });
  return Response.json({ trip: { ...data, miles: Number(data.miles) } });
}

/**
 * DELETE /api/mileage/trips/:id  - removes a trip from the log. It is a
 * soft delete: the row is hidden and kept, so auto-sync won't re-log it.
 */
export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const decision = await requireAdminOrInternal(request);
  if (!decision.allowed) return denyResponse(decision);
  const { id } = await params;
  const db = createAdminClient();
  const { error } = await db
    .from("mileage_trips")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", id);
  if (error) return Response.json({ error: error.message }, { status: 500 });
  return Response.json({ ok: true });
}
