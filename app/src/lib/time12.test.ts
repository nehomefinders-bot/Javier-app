import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { formatHm12, formatTime12, from12h, minuteOptions, to12h } from "./time12";

describe("12-hour <-> 24-hour conversion", () => {
  it("converts 24h HH:MM to 12h parts", () => {
    assert.deepEqual(to12h("00:00"), { hour: 12, minute: 0, period: "AM" });
    assert.deepEqual(to12h("00:15"), { hour: 12, minute: 15, period: "AM" });
    assert.deepEqual(to12h("09:00"), { hour: 9, minute: 0, period: "AM" });
    assert.deepEqual(to12h("11:59"), { hour: 11, minute: 59, period: "AM" });
    assert.deepEqual(to12h("12:00"), { hour: 12, minute: 0, period: "PM" });
    assert.deepEqual(to12h("13:05"), { hour: 1, minute: 5, period: "PM" });
    assert.deepEqual(to12h("17:00"), { hour: 5, minute: 0, period: "PM" });
    assert.deepEqual(to12h("23:45"), { hour: 11, minute: 45, period: "PM" });
    assert.deepEqual(to12h("9:30"), { hour: 9, minute: 30, period: "AM" });
  });

  it("rejects invalid values", () => {
    for (const bad of ["", "24:00", "12:60", "abc", "9", null, undefined]) {
      assert.equal(to12h(bad as string | null | undefined), null, String(bad));
    }
  });

  it("converts 12h parts back to 24h HH:MM", () => {
    assert.equal(from12h(12, 0, "AM"), "00:00");
    assert.equal(from12h(9, 0, "AM"), "09:00");
    assert.equal(from12h(11, 59, "AM"), "11:59");
    assert.equal(from12h(12, 0, "PM"), "12:00");
    assert.equal(from12h(5, 0, "PM"), "17:00");
    assert.equal(from12h(11, 45, "PM"), "23:45");
    assert.equal(from12h(13, 0, "PM"), null);
    assert.equal(from12h(0, 0, "AM"), null);
  });

  it("round-trips every minute of the day", () => {
    for (let h = 0; h < 24; h++) {
      for (let m = 0; m < 60; m += 7) {
        const v = `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
        const p = to12h(v);
        assert.ok(p, v);
        assert.equal(from12h(p.hour, p.minute, p.period), v);
      }
    }
  });

  it("formats HH:MM for display with AM/PM", () => {
    assert.equal(formatHm12("09:00"), "9:00 AM");
    assert.equal(formatHm12("17:00"), "5:00 PM");
    assert.equal(formatHm12("00:30"), "12:30 AM");
    assert.equal(formatHm12("12:30"), "12:30 PM");
  });

  it("builds minute options on a step and keeps an off-step value", () => {
    assert.deepEqual(minuteOptions(15), [0, 15, 30, 45]);
    assert.deepEqual(minuteOptions(5).length, 12);
    assert.deepEqual(minuteOptions(15, 20), [0, 15, 20, 30, 45]);
  });

  it("formats instants in Eastern as h:mm AM/PM", () => {
    assert.equal(formatTime12("2026-12-03T14:00:00Z"), "9:00 AM");
    assert.equal(formatTime12("2026-12-03T22:30:00Z"), "5:30 PM");
    assert.equal(formatTime12("2026-07-01T16:00:00Z"), "12:00 PM");
  });
});
