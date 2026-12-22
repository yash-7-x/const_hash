import { describe, expect, it } from "vitest";
import { computeLoadStats, computeRedistribution } from "../src/analysis/stats.js";

describe("redistribution calculations", () => {
  it("counts moved and unchanged keys from actual assignments", () => {
    const before = { a: "s1", b: "s1", c: "s2" };
    const after = { a: "s1", b: "s3", c: "s2" };
    const stats = computeRedistribution(before, after, ["s1", "s2"], ["s1", "s2", "s3"]);
    expect(stats.totalKeys).toBe(3);
    expect(stats.keysMoved).toBe(1);
    expect(stats.keysUnchanged).toBe(2);
    expect(stats.percentMoved).toBeCloseTo(33.333, 2);
  });

  it("computes load, min, max, and standard deviation", () => {
    const stats = computeLoadStats({ k1: "a", k2: "a", k3: "b", k4: "b" }, ["a", "b"]);
    expect(stats.perServer).toEqual({ a: 2, b: 2 });
    expect(stats.maxLoad).toBe(2);
    expect(stats.minLoad).toBe(2);
    expect(stats.stdDev).toBe(0);
    expect(stats.loadPercent.a).toBe(50);
  });
});
