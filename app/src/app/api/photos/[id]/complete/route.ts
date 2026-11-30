import { adminOrResponse, errorResponse } from "@/lib/api-auth";
import { completeUpload } from "@/lib/galleries";

// Reads the original and makes a thumbnail; big photos need a little time
export const maxDuration = 60;

/** POST /api/photos/{id}/complete (admin): verify upload, make thumbnail. */
export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await adminOrResponse();
  if ("response" in auth) return auth.response;
  const { id } = await params;
  try {
    return Response.json(await completeUpload(id));
  } catch (err) {
    return errorResponse(err);
  }
}
