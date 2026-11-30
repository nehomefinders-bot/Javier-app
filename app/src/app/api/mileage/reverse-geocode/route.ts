import { denyResponse, requireAdminOrInternal } from "@/lib/access";
import { reverseGeocode } from "@/lib/mileage/geo";

/** GET /api/mileage/reverse-geocode?lat=..&lon=..  -> { address } (live GPS start/end) */
export async function GET(request: Request) {
  const decision = await requireAdminOrInternal(request);
  if (!decision.allowed) return denyResponse(decision);
  const sp = new URL(request.url).searchParams;
  const lat = Number(sp.get("lat"));
  const lon = Number(sp.get("lon"));
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
    return Response.json({ error: "Bad coordinates" }, { status: 422 });
  }
  try {
    return Response.json({ address: await reverseGeocode(lat, lon) });
  } catch {
    return Response.json({ address: null });
  }
}
