/**
 * Gap between jobs: the greater of the default buffer and the travel time.
 * They are never added together (that would double-count).
 *
 * Contract example: a shoot at 2:00 PM lasting 2 hours ends at 4:00 PM.
 *   60 minutes of travel → next slot starts 5:00 PM
 *   30 minutes of travel → next slot starts 4:30 PM
 * (With a 30-minute default buffer, max(buffer, travel) matches both.)
 */

export function gapNeededMinutes(bufferMinutes: number, travelMinutes: number): number {
  const buffer = Math.max(0, bufferMinutes || 0);
  const travel = Math.max(0, travelMinutes || 0);
  return Math.max(buffer, travel);
}

/** Earliest time the next job may start after a job that ends at `jobEnd`. */
export function earliestStartAfterJob(jobEnd: Date, bufferMinutes: number, travelMinutes: number): Date {
  return new Date(jobEnd.getTime() + gapNeededMinutes(bufferMinutes, travelMinutes) * 60_000);
}

export function slotFitsTravel(opts: {
  slotStart: Date;
  slotEnd: Date;
  previousEnd?: Date | null;
  nextStart?: Date | null;
  travelFromPrevious: number;
  travelToNext: number;
  bufferMinutes: number;
}): boolean {
  if (opts.previousEnd && opts.slotStart < earliestStartAfterJob(opts.previousEnd, opts.bufferMinutes, opts.travelFromPrevious)) {
    return false;
  }
  if (opts.nextStart && opts.nextStart < earliestStartAfterJob(opts.slotEnd, opts.bufferMinutes, opts.travelToNext)) {
    return false;
  }
  return true;
}
