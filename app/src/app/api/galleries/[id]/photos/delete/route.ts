import { z } from "zod";
import { adminOrResponse, errorResponse } from "@/lib/api-auth";
import { deletePhotos } from "@/lib/galleries";

/** POST /api/galleries/{id}/photos/delete (admin). Body: { ids: string[] } */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await adminOrResponse();
  if ("response" in auth) return auth.response;
  const { id } = await params;
  const parsed = z
    .object({ ids: z.array(z.string().uuid()).min(1).max(1000) })
    .safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Invalid photo list" }, { status: 422 });
  try {
    return Response.json({ deleted: await deletePhotos(id, parsed.data.ids) });
  } catch (err) {
    return errorResponse(err);
  }
}
