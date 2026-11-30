import { z } from "zod";
import { adminOrResponse, errorResponse } from "@/lib/api-auth";
import { deletePhoto, setSample } from "@/lib/galleries";

/** PATCH /api/photos/{id} (admin). Body: { is_sample: boolean } */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await adminOrResponse();
  if ("response" in auth) return auth.response;
  const { id } = await params;
  const parsed = z.object({ is_sample: z.boolean() }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Invalid input" }, { status: 422 });
  try {
    await setSample(id, parsed.data.is_sample);
    return Response.json({ ok: true });
  } catch (err) {
    return errorResponse(err);
  }
}

/** DELETE /api/photos/{id} (admin): removes the photo and all its files. */
export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await adminOrResponse();
  if ("response" in auth) return auth.response;
  const { id } = await params;
  try {
    await deletePhoto(id);
    return Response.json({ ok: true });
  } catch (err) {
    return errorResponse(err);
  }
}
