import { z } from "zod";
import { denyResponse, requireAdminOrInternal } from "@/lib/access";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSettings, toPublicSettings } from "@/lib/mileage/data";
const NO_STORE = { "Cache-Control": "no-store, no-cache, must-revalidate" };

export async function GET(request: Request) {
  const decision = await requireAdminOrInternal(request);
  if (!decision.allowed) return denyResponse(decision);
  return Response.json({ settings: toPublicSettings(await getSettings()) }, { headers: NO_STORE });
}

const settingsInput = z.object({
  home_address: z.string().trim().max(500).nullable().optional(),
  starting_odometer: z.coerce.number().min(0).max(2000000).nullable().optional(),
  odometer_year: z.coerce.number().int().min(2000).max(2100).nullable().optional(),
  rate_per_mile: z.coerce.number().min(0).max(5).optional(),
  rate_label: z.string().trim().max(40).optional(),
  timezone: z.string().trim().max(60).optional(),
  // "" clears the feed; null/undefined leaves it as is
  calendar_ics_url: z
    .string()
    .trim()
    .max(1000)
    .refine((v) => v === "" || /^(https|webcal):\/\//i.test(v), "Must be an https:// or webcal:// iCal address")
    .nullable()
    .optional(),
  auto_log: z.boolean().optional(),
  lookback_days: z.coerce.number().int().min(1).max(366).optional(),
});

/** PUT /api/mileage/settings  - partial update of the single settings row. */
export async function PUT(request: Request) {
  const decision = await requireAdminOrInternal(request);
  if (!decision.allowed) return denyResponse(decision);
  const parsed = settingsInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: "Invalid settings", issues: parsed.error.flatten().fieldErrors }, { status: 422 });
  }
  const patch: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(parsed.data)) {
    if (v === undefined) continue;
    if (k === "calendar_ics_url") {
      if (v === null) continue;
      patch[k] = v === "" ? null : v;
    } else if (k === "home_address") {
      patch[k] = v === "" ? null : v;
    } else patch[k] = v;
  }
  if (patch.timezone) {
    try {
      new Intl.DateTimeFormat("en-US", { timeZone: String(patch.timezone) });
    } catch {
      return Response.json({ error: "Unknown time zone" }, { status: 422 });
    }
  }
  const db = createAdminClient();
  const { error } = await db.from("mileage_settings").upsert({ id: 1, ...patch });
  if (error) return Response.json({ error: error.message }, { status: 500 });
  return Response.json({ settings: toPublicSettings(await getSettings()) });
}
