import { z } from "zod";
import { adminOrResponse, errorResponse } from "@/lib/api-auth";
import { getWatermarkSettings, publicSettings, saveWatermarkSettings } from "@/lib/watermark/settings";
import { WATERMARK_POSITIONS } from "@/lib/watermark/types";

export const dynamic = "force-dynamic";

const patch = z.object({
  mode: z.enum(["logo", "text"]).optional(),
  text: z.string().trim().max(80).optional(),
  opacity: z.number().min(0.05).max(1).optional(),
  position: z.enum(WATERMARK_POSITIONS).optional(),
  scale: z.number().min(0.08).max(0.9).optional(),
});

/** GET /api/watermark/settings (admin). */
export async function GET() {
  const auth = await adminOrResponse();
  if ("response" in auth) return auth.response;
  return Response.json(publicSettings(await getWatermarkSettings()));
}

/** PUT /api/watermark/settings (admin). Does not regenerate existing previews. */
export async function PUT(request: Request) {
  const auth = await adminOrResponse();
  if ("response" in auth) return auth.response;
  const parsed = patch.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Please check the watermark settings" }, { status: 422 });
  try {
    return Response.json(publicSettings(await saveWatermarkSettings(parsed.data)));
  } catch (err) {
    return errorResponse(err);
  }
}
