import { z } from "zod";
import { denyResponse, requireAdminOrInternal } from "@/lib/access";
import { BlockError, createBlock, listBlocks } from "@/lib/calendar/blocks";

export const dynamic = "force-dynamic";
const NO_STORE = { "Cache-Control": "no-store, no-cache, must-revalidate" };

const createInput = z.object({
  title: z.string().trim().max(200).nullable().optional(),
  starts_at: z.string().datetime({ offset: true }),
  ends_at: z.string().datetime({ offset: true }),
  all_day: z.boolean().optional(),
  notes: z.string().trim().max(2000).nullable().optional(),
});

/** GET /api/appointments/blocks?from=ISO&to=ISO (admin) */
export async function GET(request: Request) {
  const decision = await requireAdminOrInternal(request);
  if (!decision.allowed) return denyResponse(decision);
  const u = new URL(request.url);
  const from = new Date(u.searchParams.get("from") ?? Date.now() - 30 * 86400000);
  const to = new Date(u.searchParams.get("to") ?? Date.now() + 365 * 86400000);
  if (isNaN(+from) || isNaN(+to)) return Response.json({ error: "Bad dates" }, { status: 422 });
  return Response.json(await listBlocks({ from, to }), { headers: NO_STORE });
}

/** POST /api/appointments/blocks (admin) — block off unavailable time. */
export async function POST(request: Request) {
  const decision = await requireAdminOrInternal(request);
  if (!decision.allowed) return denyResponse(decision);
  const parsed = createInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Please check the blocked time" }, { status: 422 });
  try {
    return Response.json(await createBlock(parsed.data), { status: 201 });
  } catch (e) {
    if (e instanceof BlockError) return Response.json({ error: e.message }, { status: e.status });
    console.error(e);
    return Response.json({ error: "Could not save the blocked time" }, { status: 500 });
  }
}
