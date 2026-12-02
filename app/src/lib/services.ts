import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

/** Shape Aileen's invoice module (and any other consumer) can rely on. */
export interface ServiceCatalogItem {
  id: string;
  name: string;
  description: string | null;
  category: string | null;
  /** Catalog price in the smallest currency unit. 0 means not set yet. */
  price_cents: number;
  /** Alias of price_cents (column name on public.services). */
  base_price_cents: number;
  currency: string;
  /** Estimated job duration from the catalog (not including prep buffer). */
  duration_minutes: number;
  base_minutes: number;
  prep_buffer_minutes: number;
  active: boolean;
  sort_order: number;
}

export function toCatalogItem(row: {
  id: string;
  name: string;
  description?: string | null;
  category?: string | null;
  base_price_cents?: number | null;
  currency?: string | null;
  base_minutes?: number | null;
  prep_buffer_minutes?: number | null;
  active?: boolean | null;
  sort_order?: number | null;
}): ServiceCatalogItem {
  const price = row.base_price_cents ?? 0;
  const duration = row.base_minutes ?? 0;
  const currency = (row.currency || "usd").toLowerCase();
  return {
    id: row.id,
    name: row.name,
    description: row.description ?? null,
    category: row.category ?? null,
    price_cents: price,
    base_price_cents: price,
    currency,
    duration_minutes: duration,
    base_minutes: duration,
    prep_buffer_minutes: row.prep_buffer_minutes ?? 0,
    active: row.active ?? true,
    sort_order: row.sort_order ?? 0,
  };
}

export async function listServiceCatalog(opts?: { activeOnly?: boolean }): Promise<ServiceCatalogItem[]> {
  const db = createAdminClient();
  let q = db
    .from("services")
    .select("id, name, description, category, base_price_cents, currency, base_minutes, prep_buffer_minutes, active, sort_order")
    .order("sort_order")
    .order("name");
  if (opts?.activeOnly) q = q.eq("active", true);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []).map(toCatalogItem);
}

export async function getServiceCatalogItem(id: string): Promise<ServiceCatalogItem | null> {
  const db = createAdminClient();
  const { data, error } = await db
    .from("services")
    .select("id, name, description, category, base_price_cents, currency, base_minutes, prep_buffer_minutes, active, sort_order")
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  return data ? toCatalogItem(data) : null;
}

/** Slot length: job duration (estimate or catalog base) plus the service prep buffer. */
export function slotLengthMinutes(opts: { durationMinutes: number; prepBufferMinutes?: number | null }): number {
  return Math.min(Math.max((opts.durationMinutes || 0) + (opts.prepBufferMinutes ?? 0), 15), 12 * 60);
}
