import { describe, expect, it } from "vitest";
import { HashRing } from "../src/hashing/hashRing.js";
import type { PhysicalServer } from "../src/hashing/types.js";

function server(id: string, status: PhysicalServer["status"] = "active"): PhysicalServer {
  return { id, name: id, capacity: 1, status };
}

describe("replication placement", () => {
  it("selects distinct physical servers while walking clockwise", () => {
    const positions: Record<string, number> = {
      "a#vn0": 10,
      "a#vn1": 20,
      "b#vn0": 30,
      "b#vn1": 40,
      "c#vn0": 50,
      "c#vn1": 60,
      user_101: 15,
    };
    const ring = new HashRing({ hasher: (input) => positions[input] ?? 0 });
    ring.rebuild([server("a"), server("b"), server("c")], 2);
    const placement = ring.findReplicaOwners("user_101", 3);
    expect(placement.primaryOwner).toBe("a");
    expect(placement.replicaOwners).toEqual(["a", "b", "c"]);
    expect(new Set(placement.replicaOwners).size).toBe(placement.replicaOwners.length);
  });

  it("does not treat two virtual nodes of the same server as separate replicas", () => {
    const positions: Record<string, number> = {
      "a#vn0": 10,
      "a#vn1": 11,
      "a#vn2": 12,
      "b#vn0": 50,
      "b#vn1": 51,
      "b#vn2": 52,
      key: 9,
    };
    const ring = new HashRing({ hasher: (input) => positions[input] ?? 0 });
    ring.rebuild([server("a"), server("b")], 3);
    const placement = ring.findReplicaOwners("key", 2);
    expect(placement.replicaOwners).toEqual(["a", "b"]);
  });

  it("assigns fewer replicas when the cluster is smaller than the replication factor", () => {
    const ring = new HashRing();
    ring.rebuild([server("only")], 8);
    const placement = ring.findReplicaOwners("user_101", 3);
    expect(placement.replicaOwners).toEqual(["only"]);
  });

  it("returns no replicas for an empty cluster", () => {
    const ring = new HashRing();
    ring.rebuild([], 4);
    expect(ring.findReplicaOwners("user_101", 2).replicaOwners).toEqual([]);
  });

  it("skips crashed servers when choosing replicas", () => {
    const ring = new HashRing();
    ring.rebuild([server("a"), server("b", "crashed"), server("c")], 12);
    const placement = ring.findReplicaOwners("product_101", 3);
    expect(placement.replicaOwners).not.toContain("b");
    expect(placement.replicaOwners.length).toBeLessThanOrEqual(2);
  });
});
