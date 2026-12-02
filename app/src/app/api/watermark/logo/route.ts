import { adminOrResponse, errorResponse } from "@/lib/api-auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { PHOTO_BUCKET } from "@/lib/storage";
import { loadDefaultLogo } from "@/lib/watermark/apply";
import { getWatermarkSettings, saveWatermarkSettings } from "@/lib/watermark/settings";
import { WATERMARK_LOGO_PATH } from "@/lib/watermark/types";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const TYPES: Record<string, string> = {
  "image/png": "image/png",
  "image/jpeg": "image/jpeg",
  "image/webp": "image/webp",
};

/** GET /api/watermark/logo (admin): the current logo (custom or the default Javier logo). */
export async function GET() {
  const auth = await adminOrResponse();
  if ("response" in auth) return auth.response;
  const s = await getWatermarkSettings();
  if (s.logo_path) {
    const db = createAdminClient();
    const { data, error } = await db.storage.from(PHOTO_BUCKET).download(s.logo_path);
    if (!error && data) {
      const buf = Buffer.from(await data.arrayBuffer());
      return new Response(buf, { headers: { "Content-Type": data.type || "image/png", "Cache-Control": "private, no-store" } });
    }
  }
  const fallback = loadDefaultLogo();
  if (!fallback) return Response.json({ error: "Default logo is not available" }, { status: 404 });
  return new Response(new Uint8Array(fallback), {
    headers: { "Content-Type": "image/png", "Cache-Control": "private, max-age=3600" },
  });
}

/** POST /api/watermark/logo (admin): upload a custom logo (multipart field "logo"). */
export async function POST(request: Request) {
  const auth = await adminOrResponse();
  if ("response" in auth) return auth.response;
  const form = await request.formData().catch(() => null);
  const file = form?.get("logo");
  if (!(file instanceof File)) return Response.json({ error: "Please choose a logo image" }, { status: 422 });
  if (file.size > 2.5 * 1024 * 1024) return Response.json({ error: "That file is bigger than 2.5 MB" }, { status: 422 });
  const type = TYPES[file.type];
  if (!type) return Response.json({ error: "Use a PNG, JPG or WebP image" }, { status: 422 });
  try {
    const db = createAdminClient();
    const body = Buffer.from(await file.arrayBuffer());
    const { error } = await db.storage.from(PHOTO_BUCKET).upload(WATERMARK_LOGO_PATH, body, { contentType: type, upsert: true });
    if (error) throw error;
    await saveWatermarkSettings({ logo_path: WATERMARK_LOGO_PATH });
    return Response.json({ ok: true, has_custom_logo: true });
  } catch (err) {
    return errorResponse(err);
  }
}

/** DELETE /api/watermark/logo (admin): go back to the built-in Javier logo. */
export async function DELETE() {
  const auth = await adminOrResponse();
  if ("response" in auth) return auth.response;
  try {
    await saveWatermarkSettings({ logo_path: null });
    return Response.json({ ok: true, has_custom_logo: false });
  } catch (err) {
    return errorResponse(err);
  }
}
