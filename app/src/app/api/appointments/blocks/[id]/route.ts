import { z } from "zod";
import { denyResponse, requireAdminOrInternal } from "@/lib/access";
import { BlockError, removeBlock, updateBlock } from "@/lib/calendar/blocks";

export const dynamic = "force-dynamic";

const patchInput = z.object({
  title: z.string().trim().max(200).nullable().optional(),
  starts_at: z.string().datetime({ offset: true }).optional(),
  ends_at: z.string().datetime({ offset: true }).optional(),
  all_day: z.boolean().optional(),
  notes: z.string().trim().max(2000).nullable().optional(),
  /** true: soft-remove the block (the row is kept, it no longer hides slots). */
  remove: z.boolean().optional(),
});

/** PATCH /api/appointments/blocks/:id (admin). { remove: true } soft-removes it. */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const decision = await requireAdminOrInternal(request);
  if (!decision.allowed) return denyResponse(decision);
  const { id } = await params;
  const parsed = patchInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Please check the blocked time" }, { status: 422 });
  try {
    if (parsed.data.remove) {
      await removeBlock(id);
      return Response.json({ ok: true, removed: true });
    }
    const { remove: _r, ...fields } = parsed.data;
    void _r;
    return Response.json(await updateBlock(id, fields));
  } catch (e) {
    if (e instanceof BlockError) return Response.json({ error: e.message }, { status: e.status });
    console.error(e);
    return Response.json({ error: "Could not update the blocked time" }, { status: 500 });
  }
}
