import { timingSafeEqual } from "node:crypto";
import { denyResponse, requireAdminOrInternal } from "@/lib/access";
import { syncMileage } from "@/lib/mileage/sync";

export const maxDuration = 60;
export const dynamic = "force-dynamic";

function isCron(request: Request) {
  const secret = process.env.CRON_SECRET;
  const auth = request.headers.get("authorization") ?? "";
  if (!secret) return false;
  const a = Buffer.from(auth);
  const b = Buffer.from(`Bearer ${secret}`);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** GET /api/mileage/sync  - the daily Vercel cron (Authorization: Bearer $CRON_SECRET). */
export async function GET(request: Request) {
  if (!isCron(request)) {
    const decision = await requireAdminOrInternal(request);
    if (!decision.allowed) return denyResponse(decision);
  }
  return Response.json(await syncMileage({ trigger: isCron(request) ? "cron" : "api" }));
}

/** POST /api/mileage/sync  - "Sync now" button and page-open sync (admin). */
export async function POST(request: Request) {
  const decision = await requireAdminOrInternal(request);
  if (!decision.allowed) return denyResponse(decision);
  return Response.json(await syncMileage({ trigger: "dashboard" }));
}
