import "server-only";
import { routeBetween } from "@/lib/travel/adapter";
import type { TravelResult } from "@/lib/travel/types";

export type TravelEstimate = TravelResult;

/**
 * Driving time between two job addresses (or home and a job).
 * Uses the P4 travel service: cached Google Routes, then OSRM, then the
 * default travel minutes from Scheduling settings.
 */
export async function estimateTravelMinutes(
  fromAddress: string | null | undefined,
  toAddress: string | null | undefined,
  defaultMinutes: number,
): Promise<TravelEstimate> {
  return routeBetween(fromAddress, toAddress, { defaultMinutes, allowDefault: true });
}
