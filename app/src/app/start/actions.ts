"use server";

import { headers } from "next/headers";
import { hashIp, intakeSchema, IntakeError, submitIntake, type IntakeResult } from "@/lib/intake";

export type SubmitState =
  | { ok: true; result: IntakeResult }
  | { ok: false; error: string; field?: string; code?: string };

/** Public: the intake form posts its answers here as JSON. */
export async function submitIntakeAction(json: string): Promise<SubmitState> {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    return { ok: false, error: "Something went wrong. Please try again." };
  }
  const parsed = intakeSchema.safeParse(data);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    // Spam trap filled in: pretend all is well, save nothing
    if (issue?.path[0] === "website") {
      return { ok: false, error: "Please check the form and try again." };
    }
    return { ok: false, error: issue?.message ?? "Please check the form.", field: String(issue?.path[0] ?? "") };
  }

  const h = await headers();
  const ip = (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || h.get("x-real-ip");
  try {
    return { ok: true, result: await submitIntake(parsed.data, hashIp(ip)) };
  } catch (e) {
    if (e instanceof IntakeError) return { ok: false, error: e.message, code: e.code };
    console.error("intake submit failed", e);
    return { ok: false, error: "We couldn't send your request. Please try again in a minute." };
  }
}
