import { denyResponse, requireAdminOrInternal } from "@/lib/access";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

/**
 * GET /api/customers/search?q=
 * Admin: find existing clients to attach to an appointment.
 */
export async function GET(request: Request) {
  const decision = await requireAdminOrInternal(request);
  if (!decision.allowed) return denyResponse(decision);
  const q = new URL(request.url).searchParams.get("q")?.trim() ?? "";
  const db = createAdminClient();
  let query = db
    .from("customers")
    .select("id, full_name, email, phone, projects(id, title, property_address, status), customer_addresses(address)")
    .order("full_name")
    .limit(20);
  if (q) {
    const like = `%${q.replace(/[%_]/g, "")}%`;
    query = query.or(`full_name.ilike.${like},email.ilike.${like},phone.ilike.${like}`);
  }
  const { data, error } = await query;
  if (error) {
    console.error(error);
    return Response.json({ error: "Could not search clients" }, { status: 500 });
  }
  return Response.json(data ?? []);
}
