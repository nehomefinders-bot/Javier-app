import { z } from "zod";
import { adminOrResponse, errorResponse } from "@/lib/api-auth";
import { generatePreviewsAll, generatePreviewsForGallery } from "@/lib/watermark/generate";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const input = z.object({
  gallery_id: z.string().uuid().optional(),
  force: z.boolean().optional(),
});

/**
 * POST /api/watermark/regenerate (admin)
 * Body: { gallery_id?: uuid, force?: boolean }
 * Writes new watermarked previews. Originals are never touched.
 * May need more than one click if a gallery has many photos (returns `remaining`).
 */
export async function POST(request: Request) {
  const auth = await adminOrResponse();
  if ("response" in auth) return auth.response;
  const parsed = input.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) return Response.json({ error: "Invalid request" }, { status: 422 });
  try {
    const result = parsed.data.gallery_id
      ? await generatePreviewsForGallery(parsed.data.gallery_id, { force: parsed.data.force ?? true })
      : await generatePreviewsAll({ force: parsed.data.force ?? true });
    return Response.json(result);
  } catch (err) {
    return errorResponse(err);
  }
}
