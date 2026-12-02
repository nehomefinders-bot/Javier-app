import { denyResponse, requireAdminOrInternal } from "@/lib/access";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store, no-cache, must-revalidate" };

/**
 * GET /api/customers/search?q=  or  ?id=
 * Admin: find existing clients to attach to an appointment (includes their projects).
 */
export async function GET(request: Request) {
  const decision = await requireAdminOrInternal(request);
  if (!decision.allowed) return denyResponse(decision);
  const u = new URL(request.url);
  const q = u.searchParams.get("q")?.trim() ?? "";
  const id = u.searchParams.get("id")?.trim() ?? "";
  const db = createAdminClient();
  let query = db
    .from("customers")
    .select("id, full_name, email, phone, projects(id, title, property_address, status), customer_addresses(address)")
    .order("full_name")
    .limit(20);
  if (id) {
    query = query.eq("id", id);
  } else if (q) {
    const like = `%${q.replace(/[%_]/g, "")}%`;
    query = query.or(`full_name.ilike.${like},email.ilike.${like},phone.ilike.${like}`);
  }
  const { data, error } = await query;
  if (error) {
    console.error(error);
    return Response.json({ error: "Could not search clients" }, { status: 500, headers: NO_STORE });
  }
  return Response.json(data ?? [], { headers: NO_STORE });
}
