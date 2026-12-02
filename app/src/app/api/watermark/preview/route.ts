import { adminOrResponse, errorResponse } from "@/lib/api-auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { PHOTO_BUCKET } from "@/lib/storage";
import { applyWatermark, loadDefaultLogo, sampleBackground } from "@/lib/watermark/apply";
import { getWatermarkSettings, normalizeSettings } from "@/lib/watermark/settings";
import { WATERMARK_POSITIONS } from "@/lib/watermark/types";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/**
 * POST /api/watermark/preview (admin)
 * Body: optional settings override + optional { photo_id }.
 * Returns a JPEG of the watermark on a stand-in image (or that photo).
 */
export async function POST(request: Request) {
  const auth = await adminOrResponse();
  if ("response" in auth) return auth.response;
  try {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const current = await getWatermarkSettings();
    const settings = normalizeSettings({
      ...current,
      mode: body.mode as never,
      text: body.text as never,
      opacity: body.opacity as never,
      position: (WATERMARK_POSITIONS as readonly string[]).includes(String(body.position)) ? (body.position as never) : current.position,
      scale: body.scale as never,
      logo_path: current.logo_path,
    });
    let source = await sampleBackground();
    if (typeof body.photo_id === "string" && body.photo_id) {
      const db = createAdminClient();
      const { data: photo } = await db
        .from("photos")
        .select("original_path, status")
        .eq("id", body.photo_id)
        .maybeSingle();
      if (photo?.status === "uploaded" && photo.original_path) {
        const { data } = await db.storage.from(PHOTO_BUCKET).download(photo.original_path);
        if (data) source = Buffer.from(await data.arrayBuffer());
      }
    }
    let logo: Buffer | null = null;
    if (settings.mode === "logo" && settings.logo_path) {
      const db = createAdminClient();
      const { data } = await db.storage.from(PHOTO_BUCKET).download(settings.logo_path);
      if (data) logo = Buffer.from(await data.arrayBuffer());
    }
    const jpeg = await applyWatermark(source, settings, logo ?? loadDefaultLogo());
    return new Response(new Uint8Array(jpeg), { headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, no-store" } });
  } catch (err) {
    return errorResponse(err);
  }
}
