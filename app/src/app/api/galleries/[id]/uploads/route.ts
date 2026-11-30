import { z } from "zod";
import { adminOrResponse, errorResponse } from "@/lib/api-auth";
import { prepareUploads } from "@/lib/galleries";

const body = z.object({
  files: z
    .array(z.object({ name: z.string().min(1).max(255), size: z.number().int().positive(), type: z.string().max(100) }))
    .min(1)
    .max(100),
});

/**
 * POST /api/galleries/{id}/uploads  (admin)
 * Body: { files: [{ name, size, type }] }
 * Returns one signed upload URL per file. The browser PUTs each file to its
 * URL, then calls POST /api/photos/{photoId}/complete.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await adminOrResponse();
  if ("response" in auth) return auth.response;
  const { id } = await params;

  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Invalid file list" }, { status: 422 });

  try {
    return Response.json({ uploads: await prepareUploads(id, parsed.data.files) });
  } catch (err) {
    return errorResponse(err);
  }
}
