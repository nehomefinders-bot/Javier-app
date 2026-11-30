import "server-only";
import { getSession, type Session } from "@/lib/auth";

/**
 * For admin-only JSON API routes. Returns the session, or a ready-made
 * 401/403 response to send back.
 */
export async function adminOrResponse(): Promise<{ session: Session } | { response: Response }> {
  const session = await getSession();
  if (!session) return { response: Response.json({ error: "Not signed in" }, { status: 401 }) };
  if (session.profile.role !== "admin") {
    return { response: Response.json({ error: "Admins only" }, { status: 403 }) };
  }
  return { session };
}

/** Turns a thrown error into a JSON response without leaking internals. */
export function errorResponse(err: unknown): Response {
  const status = typeof (err as { status?: unknown })?.status === "number" ? (err as { status: number }).status : 500;
  const message =
    status < 500 && err instanceof Error ? err.message : "Something went wrong. Please try again.";
  if (status >= 500) console.error(err);
  return Response.json({ error: message }, { status });
}
