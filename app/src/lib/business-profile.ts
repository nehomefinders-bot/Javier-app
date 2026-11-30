import "server-only";
import { createClient } from "@/lib/supabase/server";

/**
 * Settings > Business Profile. One row for the business; used on invoices,
 * invoice emails and the customer portal.
 */
export interface BusinessProfile {
  friendly_name: string;
  legal_name: string | null;
  email: string | null;
  phone: string | null;
  website: string | null;
  niche: string | null;
  currency: string;
  timezone: string;
  logo_path: string | null;
  logo_url: string | null;
  address_line1: string | null;
  address_line2: string | null;
  city: string | null;
  state: string | null;
  postal_code: string | null;
  country: string;
  rep_first_name: string | null;
  rep_last_name: string | null;
  rep_email: string | null;
  rep_position: string | null;
  rep_phone: string | null;
  updated_at: string;
}

export const EMPTY_PROFILE: BusinessProfile = {
  friendly_name: "Javier Rosa Photography",
  legal_name: null,
  email: null,
  phone: null,
  website: null,
  niche: null,
  currency: "USD",
  timezone: "America/New_York",
  logo_path: null,
  logo_url: null,
  address_line1: null,
  address_line2: null,
  city: null,
  state: null,
  postal_code: null,
  country: "United States",
  rep_first_name: null,
  rep_last_name: null,
  rep_email: null,
  rep_position: null,
  rep_phone: null,
  updated_at: new Date(0).toISOString(),
};

/** The business profile, readable by any signed-in user (RLS). */
export async function getBusinessProfile(): Promise<BusinessProfile> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("business_profile")
    .select("*")
    .eq("id", true)
    .maybeSingle<BusinessProfile>();
  return data ?? EMPTY_PROFILE;
}

/** Address as display lines, e.g. for an invoice header. */
export function addressLines(p: BusinessProfile): string[] {
  const cityLine = [p.city, [p.state, p.postal_code].filter(Boolean).join(" ")]
    .filter(Boolean)
    .join(", ");
  return [p.address_line1, p.address_line2, cityLine, p.country && p.address_line1 ? p.country : null].filter(
    (l): l is string => Boolean(l && l.trim()),
  );
}
