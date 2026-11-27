import { denyResponse, requireAdminOrInternal } from "@/lib/access";
import { matchOrCreateCustomer, matchOrCreateInput } from "@/lib/customers";

/**
 * POST /api/customers/match-or-create
 *
 * Handoff 1 for Peter's booking form. Call it from the SERVER side of
 * the booking submit (never from the browser), with header
 *   x-internal-secret: $INTERNAL_API_SECRET
 * A signed-in admin can also call it (e.g. manual booking).
 *
 * Inside this same Next.js app, Peter can skip HTTP and import
 * matchOrCreateCustomer() from "@/lib/customers" directly.
 *
 * Body:     { name, email, phone?, address?, service_id?, service_name?, appointment_id?, notes? }
 * Response: { customer_id, project_id, matched }
 */
export async function POST(request: Request) {
  const decision = await requireAdminOrInternal(request);
  if (!decision.allowed) return denyResponse(decision);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Body must be JSON" }, { status: 400 });
  }

  const parsed = matchOrCreateInput.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: "Invalid input", issues: parsed.error.flatten().fieldErrors },
      { status: 422 },
    );
  }

  try {
    const result = await matchOrCreateCustomer(parsed.data);
    return Response.json(result, { status: result.matched ? 200 : 201 });
  } catch (err) {
    console.error("match-or-create failed", err);
    return Response.json({ error: "Could not save customer" }, { status: 500 });
  }
}
