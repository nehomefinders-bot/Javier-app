import { getSession } from "@/lib/auth";
import { isGalleryUnlocked } from "@/lib/access";
import { createAdminClient } from "@/lib/supabase/admin";
import { recordDownload, signedOriginals } from "@/lib/delivery";

/**
 * GET /api/galleries/{id}/download
 *
 * Download all. Returns short-lived signed URLs for every full-resolution
 * original; the browser streams them into one zip. Same rules as the file
 * route: admin always; the client only for their own gallery, with access
 * granted, and only once it is unlocked (paid or released).
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return Response.json({ error: "Not found" }, { status: 404 });

  const session = await getSession();
  if (!session) return Response.json({ error: "Not signed in" }, { status: 401 });

  const db = createAdminClient();
  const { data: gallery } = await db
    .from("galleries")
    .select("id, title, customer_id, access_granted")
    .eq("id", id)
    .maybeSingle();
  if (!gallery) return Response.json({ error: "Not found" }, { status: 404 });

  const isAdmin = session.profile.role === "admin";
  if (!isAdmin) {
    if (gallery.customer_id !== session.profile.customer_id || !gallery.access_granted) {
      return Response.json({ error: "Not found" }, { status: 404 });
    }
    if (!(await isGalleryUnlocked(id))) {
      return Response.json({ error: "This gallery unlocks once the invoice is paid." }, { status: 403 });
    }
  }

  const files = await signedOriginals(id);
  if (!files.length) return Response.json({ error: "No photos in this gallery yet." }, { status: 404 });

  if (!isAdmin) {
    try {
      await recordDownload(id, "all");
    } catch (e) {
      console.error("recordDownload failed", e);
    }
  }

  const zipName = `${String(gallery.title || "Gallery").replace(/[\\/:*?"<>|]+/g, "_").trim() || "Gallery"}.zip`;
  return Response.json(
    { zipName, files },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
