import { describe, expect, it } from "vitest";
import { murmur3_32 } from "../src/hashing/murmur3.js";

describe("deterministic hash", () => {
  it("returns the same 32-bit value for the same input", () => {
    expect(murmur3_32("user_101")).toBe(murmur3_32("user_101"));
    expect(murmur3_32("product_101")).toBe(murmur3_32("product_101"));
  });

  it("returns an unsigned 32-bit integer", () => {
    const value = murmur3_32("order_101");
    expect(value).toBeGreaterThanOrEqual(0);
    expect(value).toBeLessThanOrEqual(0xffffffff);
    expect(Number.isInteger(value)).toBe(true);
  });

  it("changes when the input changes", () => {
    expect(murmur3_32("user_101")).not.toBe(murmur3_32("user_102"));
  });

  it("spreads sequential virtual-node labels across the ring", () => {
    const a = murmur3_32("alpha#vn0");
    const b = murmur3_32("alpha#vn1");
    const delta = Math.abs(a - b);
    expect(delta).toBeGreaterThan(1_000_000);
  });
});
