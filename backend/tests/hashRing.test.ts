import { describe, expect, it } from "vitest";
import { HashRing, vnodeCountForServer } from "../src/hashing/hashRing.js";
import type { PhysicalServer } from "../src/hashing/types.js";

function server(id: string, capacity = 1, status: PhysicalServer["status"] = "active"): PhysicalServer {
  return { id, name: id, capacity, status };
}

describe("hash ring construction", () => {
  it("creates the configured number of virtual nodes per active server", () => {
    const ring = new HashRing();
    const snapshot = ring.rebuild([server("a"), server("b")], 10);
    expect(snapshot.virtualNodes).toHaveLength(20);
    expect(snapshot.activeServerIds).toEqual(["a", "b"]);
  });

  it("maps every virtual node to a physical server", () => {
    const ring = new HashRing();
    ring.rebuild([server("alpha"), server("beta")], 5);
    for (const vnode of ring.getVirtualNodes()) {
      expect(["alpha", "beta"]).toContain(vnode.serverId);
      expect(vnode.id.startsWith(`${vnode.serverId}#vn`)).toBe(true);
    }
  });

  it("excludes crashed servers from the ring", () => {
    const ring = new HashRing();
    ring.rebuild([server("a"), server("b", 1, "crashed")], 4);
    expect(ring.getVirtualNodes().every((vnode) => vnode.serverId === "a")).toBe(true);
    expect(ring.snapshot().activeServerIds).toEqual(["a"]);
  });

  it("builds an empty ring when no active servers exist", () => {
    const ring = new HashRing();
    ring.rebuild([server("a", 1, "crashed")], 8);
    expect(ring.isEmpty()).toBe(true);
    expect(ring.findPrimaryOwner("user_101").vnode).toBeNull();
  });
});

describe("clockwise assignment and wraparound", () => {
  it("assigns a key to the first virtual node clockwise", () => {
    const positions: Record<string, number> = {
      "a#vn0": 10,
      "b#vn0": 50,
      "c#vn0": 90,
      key_mid: 40,
      key_exact: 50,
    };
    const ring = new HashRing({ hasher: (input) => positions[input] ?? 0 });
    ring.rebuild([server("a"), server("b"), server("c")], 1);

    expect(ring.findPrimaryOwner("key_mid").vnode?.serverId).toBe("b");
    expect(ring.findPrimaryOwner("key_exact").vnode?.serverId).toBe("b");
  });

  it("wraps around to the first virtual node when the key hash is past the last node", () => {
    const positions: Record<string, number> = {
      "a#vn0": 10,
      "b#vn0": 50,
      wrap_key: 99,
    };
    const ring = new HashRing({ hasher: (input) => positions[input] ?? 0 });
    ring.rebuild([server("a"), server("b")], 1);
    expect(ring.findPrimaryOwner("wrap_key").vnode?.serverId).toBe("a");
    expect(ring.clockwiseIndex(99)).toBe(0);
  });
});

describe("virtual nodes, weighting, and collisions", () => {
  it("creates one virtual node when configured with 1 vnode", () => {
    const ring = new HashRing();
    ring.rebuild([server("solo")], 1);
    expect(ring.getVirtualNodes()).toHaveLength(1);
  });

  it("allocates more virtual nodes to higher-capacity servers", () => {
    expect(vnodeCountForServer(1, 10)).toBe(10);
    expect(vnodeCountForServer(2, 10)).toBe(20);
    expect(vnodeCountForServer(0.5, 10)).toBe(5);

    const ring = new HashRing();
    ring.rebuild([server("small", 1), server("large", 2)], 10);
    const counts = ring.getVirtualNodes().reduce<Record<string, number>>((acc, vnode) => {
      acc[vnode.serverId] = (acc[vnode.serverId] ?? 0) + 1;
      return acc;
    }, {});
    expect(counts.small).toBe(10);
    expect(counts.large).toBe(20);
  });

  it("resolves hash collisions deterministically by rehashing", () => {
    const hasher = (input: string): number => {
      if (input === "a#vn0") return 7;
      if (input === "b#vn0") return 7;
      if (input === "b#vn0#c1") return 11;
      return 100;
    };
    const ring = new HashRing({ hasher });
    ring.rebuild([server("a"), server("b")], 1);
    const hashes = ring.getVirtualNodes().map((vnode) => vnode.hash).sort((x, y) => x - y);
    expect(hashes).toEqual([7, 11]);
    const beta = ring.getVirtualNodes().find((vnode) => vnode.serverId === "b");
    expect(beta?.collisionSalt).toBe(1);

    const again = new HashRing({ hasher });
    again.rebuild([server("a"), server("b")], 1);
    expect(again.getVirtualNodes()).toEqual(ring.getVirtualNodes());
  });
});

describe("topology changes", () => {
  it("moves some keys when a server is added, without remapping every key", () => {
    const ring = new HashRing();
    const keys = Array.from({ length: 200 }, (_, i) => `user_${i}`);
    ring.rebuild([server("a"), server("b"), server("c")], 20);
    const before = Object.fromEntries(keys.map((key) => [key, ring.findPrimaryOwner(key).vnode?.serverId]));

    ring.rebuild([server("a"), server("b"), server("c"), server("d")], 20);
    const after = Object.fromEntries(keys.map((key) => [key, ring.findPrimaryOwner(key).vnode?.serverId]));

    const moved = keys.filter((key) => before[key] !== after[key]).length;
    expect(moved).toBeGreaterThan(0);
    expect(moved).toBeLessThan(keys.length);
    expect(keys.every((key) => after[key] !== undefined)).toBe(true);
  });

  it("reassigns keys owned by a removed server", () => {
    const ring = new HashRing();
    const keys = Array.from({ length: 80 }, (_, i) => `order_${i}`);
    ring.rebuild([server("a"), server("b"), server("c")], 15);
    const ownedByC = keys.filter((key) => ring.findPrimaryOwner(key).vnode?.serverId === "c");
    expect(ownedByC.length).toBeGreaterThan(0);

    ring.rebuild([server("a"), server("b")], 15);
    for (const key of ownedByC) {
      expect(ring.findPrimaryOwner(key).vnode?.serverId).not.toBe("c");
    }
  });
});
