import { describe, expect, it } from "vitest";
import { computeRedistribution } from "../src/analysis/stats.js";
import { ModuloHasher } from "../src/hashing/moduloHash.js";
import type { PhysicalServer } from "../src/hashing/types.js";

function server(id: string, status: PhysicalServer["status"] = "active"): PhysicalServer {
  return { id, name: id, capacity: 1, status };
}

describe("modulo hashing", () => {
  it("assigns serverIndex = hash(key) % numberOfServers", () => {
    const hasher = new ModuloHasher((input) => (input === "user_101" ? 10 : 0));
    const placement = hasher.assign("user_101", [server("a"), server("b"), server("c")]);
    expect(placement.hash).toBe(10);
    expect(placement.serverIndex).toBe(10 % 3);
    expect(placement.primaryOwner).toBe("b");
  });

  it("uses only active servers in sorted id order", () => {
    const hasher = new ModuloHasher(() => 1);
    const placement = hasher.assign("k", [server("c"), server("a", "crashed"), server("b")]);
    expect(placement.primaryOwner).toBe("c");
  });

  it("returns no owner for an empty cluster", () => {
    const hasher = new ModuloHasher();
    expect(hasher.assign("user_101", []).primaryOwner).toBeNull();
  });

  it("remaps most keys when a server is added", () => {
    const hasher = new ModuloHasher();
    const keys = Array.from({ length: 300 }, (_, i) => `user_${i}`);
    const beforeServers = [server("a"), server("b"), server("c")];
    const afterServers = [server("a"), server("b"), server("c"), server("d")];
    const before = hasher.assignAll(keys, beforeServers);
    const after = hasher.assignAll(keys, afterServers);
    const stats = computeRedistribution(before, after, ["a", "b", "c"], ["a", "b", "c", "d"]);
    expect(stats.keysMoved).toBeGreaterThan(keys.length * 0.5);
  });
});
