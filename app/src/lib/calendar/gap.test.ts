import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { earliestStartAfterJob, gapNeededMinutes, slotFitsTravel } from "./gap.ts";

/**
 * Contract examples: a shoot at 2:00 PM lasting 2 hours (ends 4:00 PM).
 * Times are fixed instants; the clock numbers match the contract.
 */
const shootStart = new Date("2026-12-02T14:00:00.000Z");
const shootEnd = new Date("2026-12-02T16:00:00.000Z");
const BUFFER = 30;

describe("availability travel gap (Contract D)", () => {
  it("a 2-hour shoot at 2:00 PM with 1 hour of travel means the next slot is 5:00 PM", () => {
    assert.equal(shootEnd.getTime() - shootStart.getTime(), 2 * 60 * 60 * 1000);
    const next = earliestStartAfterJob(shootEnd, BUFFER, 60);
    assert.equal(next.toISOString(), new Date("2026-12-02T17:00:00.000Z").toISOString());
  });

  it("a 2-hour shoot at 2:00 PM with 30 minutes of travel means the next slot is 4:30 PM", () => {
    const next = earliestStartAfterJob(shootEnd, BUFFER, 30);
    assert.equal(next.toISOString(), new Date("2026-12-02T16:30:00.000Z").toISOString());
  });

  it("does not add the default buffer on top of travel (max, not sum)", () => {
    // 60 travel + 30 buffer would be 5:30 if they were summed; the contract is 5:00.
    assert.equal(gapNeededMinutes(30, 60), 60);
    assert.equal(gapNeededMinutes(30, 30), 30);
    assert.equal(gapNeededMinutes(30, 15), 30);
    assert.ok(
      slotFitsTravel({
        slotStart: new Date("2026-12-02T17:00:00.000Z"),
        slotEnd: new Date("2026-12-02T18:00:00.000Z"),
        previousEnd: shootEnd,
        travelFromPrevious: 60,
        travelToNext: 0,
        bufferMinutes: BUFFER,
      }),
    );
    assert.ok(
      !slotFitsTravel({
        slotStart: new Date("2026-12-02T16:45:00.000Z"),
        slotEnd: new Date("2026-12-02T17:45:00.000Z"),
        previousEnd: shootEnd,
        travelFromPrevious: 60,
        travelToNext: 0,
        bufferMinutes: BUFFER,
      }),
    );
  });

  it("checks travel both ways: a candidate must also leave enough time before the next job", () => {
    const nextJob = new Date("2026-12-02T18:00:00.000Z");
    // Candidate ending 17:15 with 60 min travel to an 18:00 job does not fit (needs until 18:15).
    assert.ok(
      !slotFitsTravel({
        slotStart: new Date("2026-12-02T16:30:00.000Z"),
        slotEnd: new Date("2026-12-02T17:15:00.000Z"),
        nextStart: nextJob,
        travelFromPrevious: 0,
        travelToNext: 60,
        bufferMinutes: BUFFER,
      }),
    );
    // Candidate ending 17:00 with 60 min travel to an 18:00 job fits exactly (same rule as 4:00 + 1 hour = 5:00).
    assert.ok(
      slotFitsTravel({
        slotStart: new Date("2026-12-02T16:30:00.000Z"),
        slotEnd: new Date("2026-12-02T17:00:00.000Z"),
        nextStart: nextJob,
        travelFromPrevious: 0,
        travelToNext: 60,
        bufferMinutes: BUFFER,
      }),
    );
  });
});
