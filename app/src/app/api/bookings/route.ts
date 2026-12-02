import { hashIp, intakeSchema, IntakeError, submitIntake } from "@/lib/intake";

export const dynamic = "force-dynamic";

/**
 * POST /api/bookings
 * Public booking / inquiry (same path as the /start form). Used by the form
 * smoke tests and any site that posts JSON instead of the server action.
 */
export async function POST(request: Request) {
  let data: unknown;
  try {
    data = await request.json();
  } catch {
    return Response.json({ ok: false, error: "Send a JSON body." }, { status: 400 });
  }
  const parsed = intakeSchema.safeParse(data);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    if (issue?.path[0] === "website") {
      return Response.json({ ok: false, error: "Please check the form and try again." }, { status: 400 });
    }
    return Response.json(
      { ok: false, error: issue?.message ?? "Please check the form.", field: String(issue?.path[0] ?? "") },
      { status: 400 },
    );
  }
  const ip = (request.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || request.headers.get("x-real-ip");
  try {
    const result = await submitIntake(parsed.data, hashIp(ip));
    return Response.json({ ok: true, result });
  } catch (e) {
    if (e instanceof IntakeError) {
      return Response.json({ ok: false, error: e.message, code: e.code }, { status: e.status });
    }
    console.error("booking post failed", e);
    return Response.json({ ok: false, error: "We couldn't send your request. Please try again in a minute." }, { status: 500 });
  }
}
