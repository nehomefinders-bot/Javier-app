import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { addYmd, bookingWindow, dateInBookingWindow } from "./window";

describe("online booking window", () => {
  const now = new Date("2026-12-02T18:00:00Z"); // 1:00 PM Eastern on Dec 2
  const tz = "America/New_York";

  it("is inclusive of today and the last day (60 days = today through today+59)", () => {
    const w = bookingWindow(60, now, tz);
    assert.equal(w.min, "2026-12-02");
    assert.equal(w.max, "2027-01-30");
    assert.equal(addYmd("2026-12-02", 59), "2027-01-30");
    assert.equal(dateInBookingWindow("2026-12-02", 60, now, tz), true);
    assert.equal(dateInBookingWindow("2027-01-30", 60, now, tz), true);
    assert.equal(dateInBookingWindow("2027-01-31", 60, now, tz), false);
    assert.equal(dateInBookingWindow("2026-12-01", 60, now, tz), false);
  });

  it("treats a 14-day window as today through today+13", () => {
    const w = bookingWindow(14, now, tz);
    assert.equal(w.max, "2026-12-15");
    assert.equal(dateInBookingWindow("2026-12-15", 14, now, tz), true);
    assert.equal(dateInBookingWindow("2026-12-16", 14, now, tz), false);
  });
});
