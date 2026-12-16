import { adminOrResponse, errorResponse } from "@/lib/api-auth";
import { getLiveMapData } from "@/lib/map/data";

export const dynamic = "force-dynamic";

/** Live Map data: Javier's last shared position, stops, next shoot and routes. Admin only. */
export async function GET() {
  const auth = await adminOrResponse();
  if ("response" in auth) return auth.response;
  try {
    return Response.json(await getLiveMapData(), { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return errorResponse(err);
  }
}
