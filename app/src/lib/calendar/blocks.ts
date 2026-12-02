import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { AvailabilityBlock } from "./types";
export type { AvailabilityBlock };

export class BlockError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

const COLS = "id, title, starts_at, ends_at, all_day, notes, created_at, updated_at";

export async function listBlocks(opts: { from: Date; to: Date }): Promise<AvailabilityBlock[]> {
  const db = createAdminClient();
  const { data, error } = await db
    .from("availability_blocks")
    .select(COLS)
    .is("deleted_at", null)
    .gte("ends_at", opts.from.toISOString())
    .lte("starts_at", opts.to.toISOString())
    .order("starts_at")
    .limit(1000);
  if (error) throw error;
  return (data ?? []) as AvailabilityBlock[];
}

export interface BlockInput {
  title?: string | null;
  starts_at: string;
  ends_at: string;
  all_day?: boolean;
  notes?: string | null;
}

export async function createBlock(input: BlockInput): Promise<AvailabilityBlock> {
  if (new Date(input.ends_at) < new Date(input.starts_at)) throw new BlockError("End time is before the start time");
  const db = createAdminClient();
  const { data, error } = await db
    .from("availability_blocks")
    .insert({
      title: input.title?.trim() || "Unavailable",
      starts_at: input.starts_at,
      ends_at: input.ends_at,
      all_day: input.all_day ?? false,
      notes: input.notes ?? null,
    })
    .select(COLS)
    .single();
  if (error || !data) throw error ?? new BlockError("Could not save the block", 500);
  return data as AvailabilityBlock;
}

export async function updateBlock(id: string, patch: Partial<BlockInput>): Promise<AvailabilityBlock> {
  const db = createAdminClient();
  const clean: Record<string, unknown> = {};
  if ("title" in patch) clean.title = patch.title?.trim() || "Unavailable";
  if ("starts_at" in patch) clean.starts_at = patch.starts_at;
  if ("ends_at" in patch) clean.ends_at = patch.ends_at;
  if ("all_day" in patch) clean.all_day = patch.all_day;
  if ("notes" in patch) clean.notes = patch.notes ?? null;
  if (clean.starts_at && clean.ends_at && new Date(String(clean.ends_at)) < new Date(String(clean.starts_at))) {
    throw new BlockError("End time is before the start time");
  }
  const { data, error } = await db.from("availability_blocks").update(clean).eq("id", id).is("deleted_at", null).select(COLS).maybeSingle();
  if (error) throw error;
  if (!data) throw new BlockError("Block not found", 404);
  return data as AvailabilityBlock;
}

/** Soft-remove. The row is kept; it no longer blocks recommended slots. */
export async function removeBlock(id: string): Promise<void> {
  const db = createAdminClient();
  const { data, error } = await db
    .from("availability_blocks")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", id)
    .is("deleted_at", null)
    .select("id")
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new BlockError("Block not found", 404);
}
