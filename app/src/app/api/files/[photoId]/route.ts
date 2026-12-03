import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { canAccessPhoto, denyResponse, type PhotoVariant } from "@/lib/access";
import { signedUrl } from "@/lib/storage";

const VARIANTS: PhotoVariant[] = ["original", "preview", "thumb"];

/**
 * GET /api/files/{photoId}?v=original|preview|thumb[&download=1]
 *
 * The only way a photo file leaves storage. Runs the central access
 * check (role, ownership, gallery access, payment lock), then redirects
 * to a signed URL that expires in SIGNED_URL_TTL_SECONDS.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ photoId: string }> },
) {
  const { photoId } = await params;
  const url = new URL(request.url);
  const v = (url.searchParams.get("v") ?? "preview") as PhotoVariant;
  if (!VARIANTS.includes(v)) {
    return Response.json({ error: "Unknown variant" }, { status: 400 });
  }

  const session = await getSession();
  const decision = await canAccessPhoto(session, photoId, v);
  if (!decision.allowed) return denyResponse(decision);

  const wantsDownload = url.searchParams.get("download") === "1" && decision.download;
  const target = await signedUrl(decision.path, {
    download: wantsDownload ? decision.filename.replace(/[\\/:*?"<>|]+/g, "_") || true : false,
  });

  // A7: a client downloading a full-resolution file marks the gallery "Downloaded".
  if (wantsDownload && decision.isCustomer) {
    try {
      const { recordDownload } = await import("@/lib/delivery");
      await recordDownload(decision.galleryId, "photo");
    } catch (e) {
      console.error("recordDownload failed", e);
    }
  }

  const res = NextResponse.redirect(target, 302);
  res.headers.set("Cache-Control", "private, no-store");
  return res;
}
