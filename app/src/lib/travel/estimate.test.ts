import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { estimateTravel, type EstimateDeps } from "./estimate.ts";
import { cacheIsFresh, shouldCallGoogle, parseGoogleDuration, minutesFromSeconds } from "./types.ts";
import { formatTravelEstimate } from "./format.ts";

function memDeps(opts?: Partial<EstimateDeps> & { capUsed?: number }) {
  const cache = new Map<string, { meters: number; seconds: number; provider: string; fetched_at: string }>();
  let usage = opts?.capUsed ?? 0;
  const googleCalls: string[] = [];
  const osrmCalls: string[] = [];
  const deps: EstimateDeps = {
    now: () => Date.parse("2026-12-02T12:00:00.000Z"),
    hasKey: true,
    useGoogle: true,
    dailyCap: 200,
    defaultMinutes: 30,
    getCache: async (o, d) => {
      const row = cache.get(`${o}|${d}`);
      return row ? { origin_key: o, dest_key: d, ...row } : null;
    },
    putCache: async (row) => {
      cache.set(`${row.origin_key}|${row.dest_key}`, {
        meters: row.meters,
        seconds: row.seconds ?? 0,
        provider: row.provider,
        fetched_at: row.fetched_at ?? new Date().toISOString(),
      });
    },
    getUsage: async () => usage,
    claimGoogleCall: async () => {
      if (usage >= (deps.dailyCap ?? 200)) return -1;
      usage += 1;
      return usage;
    },
    googleRoute: async (from, to) => {
      googleCalls.push(`${from}->${to}`);
      return { meters: 16093, seconds: 25 * 60, provider: "google" };
    },
    osrmRoute: async (from, to) => {
      osrmCalls.push(`${from}->${to}`);
      return { meters: 15000, seconds: 28 * 60, provider: "osrm" };
    },
    ...opts,
  };
  return { deps, cache, googleCalls, osrmCalls, getUsage: () => usage };
}

describe("travel cache, fallback, and daily cap (P4)", () => {
  it("returns a cached Google result within the 30-day TTL and does not call Google again", async () => {
    const { deps, cache, googleCalls } = memDeps();
    cache.set("1 main st fall river ma|10 union st new bedford ma", {
      meters: 16093,
      seconds: 25 * 60,
      provider: "google",
      fetched_at: "2026-11-20T12:00:00.000Z", // 12 days old
    });
    const first = await estimateTravel("1 Main St, Fall River, MA", "10 Union St, New Bedford, MA", deps);
    const second = await estimateTravel("1 Main St, Fall River MA", "10 Union St, New Bedford, MA", deps);
    assert.equal(first.source, "google");
    assert.equal(first.cached, true);
    assert.equal(first.minutes, 25);
    assert.equal(second.cached, true);
    assert.equal(googleCalls.length, 0);
  });

  it("calls Google once on a cache miss, then serves the same pair from cache", async () => {
    const { deps, googleCalls } = memDeps();
    const a = await estimateTravel("1 Main St, Fall River, MA", "10 Union St, New Bedford, MA", deps);
    const b = await estimateTravel("1 Main St, Fall River, MA", "10 Union St, New Bedford, MA", deps);
    assert.equal(a.source, "google");
    assert.equal(a.cached, false);
    assert.equal(a.minutes, 25);
    assert.equal(b.cached, true);
    assert.equal(b.source, "google");
    assert.equal(googleCalls.length, 1);
  });

  it("treats a cache row older than 30 days as expired and refetches", async () => {
    const { deps, cache, googleCalls } = memDeps();
    cache.set("1 main st fall river ma|10 union st new bedford ma", {
      meters: 1,
      seconds: 60,
      provider: "google",
      fetched_at: "2026-10-01T12:00:00.000Z", // > 30 days before 2026-12-02
    });
    const r = await estimateTravel("1 Main St, Fall River, MA", "10 Union St, New Bedford, MA", deps);
    assert.equal(r.cached, false);
    assert.equal(r.minutes, 25);
    assert.equal(googleCalls.length, 1);
    assert.equal(cacheIsFresh("2026-10-01T12:00:00.000Z", Date.parse("2026-12-02T12:00:00.000Z")), false);
    assert.equal(cacheIsFresh("2026-11-20T12:00:00.000Z", Date.parse("2026-12-02T12:00:00.000Z")), true);
  });

  it("falls back to OSRM when Google fails", async () => {
    const { deps, osrmCalls } = memDeps({
      googleRoute: async () => {
        throw new Error("Google down");
      },
    });
    const r = await estimateTravel("1 Main St, Fall River, MA", "10 Union St, New Bedford, MA", deps);
    assert.equal(r.source, "osrm");
    assert.equal(r.minutes, 28);
    assert.equal(r.assumed, false);
    assert.equal(osrmCalls.length, 1);
  });

  it("falls back to the default travel time when Google and OSRM both fail", async () => {
    const { deps } = memDeps({
      defaultMinutes: 30,
      googleRoute: async () => {
        throw new Error("Google down");
      },
      osrmRoute: async () => {
        throw new Error("OSRM down");
      },
    });
    const r = await estimateTravel("1 Main St, Fall River, MA", "10 Union St, New Bedford, MA", deps);
    assert.equal(r.source, "default");
    assert.equal(r.assumed, true);
    assert.equal(r.minutes, 30);
  });

  it("skips Google when no key is set and uses OSRM", async () => {
    const { deps, googleCalls, osrmCalls } = memDeps({ hasKey: false });
    const r = await estimateTravel("1 Main St, Fall River, MA", "10 Union St, New Bedford, MA", deps);
    assert.equal(r.source, "osrm");
    assert.equal(googleCalls.length, 0);
    assert.equal(osrmCalls.length, 1);
  });

  it("skips Google when the scheduling toggle is off", async () => {
    const { deps, googleCalls, osrmCalls } = memDeps({ useGoogle: false, hasKey: true });
    const r = await estimateTravel("1 Main St, Fall River, MA", "10 Union St, New Bedford, MA", deps);
    assert.equal(r.source, "osrm");
    assert.equal(googleCalls.length, 0);
    assert.equal(osrmCalls.length, 1);
  });

  it("stops calling Google after the daily cap and uses OSRM for further unique pairs", async () => {
    const { deps, googleCalls, osrmCalls } = memDeps({ dailyCap: 2 });
    const a = await estimateTravel("Address A, MA", "Address B, MA", deps);
    const b = await estimateTravel("Address C, MA", "Address D, MA", deps);
    const c = await estimateTravel("Address E, MA", "Address F, MA", deps);
    assert.equal(a.source, "google");
    assert.equal(b.source, "google");
    assert.equal(c.source, "osrm");
    assert.equal(googleCalls.length, 2);
    assert.equal(osrmCalls.length, 1);
    assert.equal(shouldCallGoogle({ hasKey: true, useGoogle: true, callsSoFar: 200, cap: 200 }), false);
    assert.equal(shouldCallGoogle({ hasKey: true, useGoogle: true, callsSoFar: 199, cap: 200 }), true);
  });

  it("uses the default when an address is missing, and 0 minutes for the same address", async () => {
    const { deps, googleCalls } = memDeps();
    const missing = await estimateTravel(null, "10 Union St, New Bedford, MA", deps);
    const same = await estimateTravel("1 Main St, Fall River, MA", "1 Main St, Fall River, MA", deps);
    assert.equal(missing.source, "default");
    assert.equal(missing.assumed, true);
    assert.equal(missing.minutes, 30);
    assert.equal(same.source, "same_address");
    assert.equal(same.minutes, 0);
    assert.equal(googleCalls.length, 0);
  });

  it("parses Google duration strings and labels estimates clearly", () => {
    assert.equal(parseGoogleDuration("1500s"), 1500);
    assert.equal(minutesFromSeconds(1500), 25);
    const live = formatTravelEstimate({ minutes: 25, source: "google" });
    assert.equal(live.label, "~25 min est.");
    assert.match(live.title, /source: Google/);
    assert.equal(live.isDefault, false);
    const def = formatTravelEstimate({ minutes: 30, source: "default", assumed: true });
    assert.equal(def.label, "~30 min est. (default)");
    assert.equal(def.isDefault, true);
    assert.match(def.title, /default travel time/i);
  });
});
