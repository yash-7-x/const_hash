import { describe, expect, it } from "vitest";
import { ClusterService } from "../src/cluster/clusterService.js";

describe("cluster service", () => {
  it("starts with a seeded cluster whose metrics come from real placement", () => {
    const service = new ClusterService();
    const snapshot = service.getSnapshot();
    expect(snapshot.overview.physicalServers).toBe(3);
    expect(snapshot.overview.totalKeys).toBe(snapshot.keys.length);
    expect(snapshot.overview.virtualNodes).toBe(snapshot.ring.virtualNodes.length);
    const assigned = snapshot.keys.filter((key) => key.primaryOwner !== null).length;
    expect(assigned).toBe(snapshot.keys.length);
  });

  it("records previous owners after a topology change", () => {
    const service = new ClusterService({ seed: false });
    service.reset();
    const before = new Map(service.listKeys().map((key) => [key.key, key.primaryOwner]));
    service.addServer({ id: "delta", capacity: 1 });
    const moved = service.listKeys().filter((key) => before.get(key.key) !== key.primaryOwner);
    expect(moved.length).toBeGreaterThan(0);
    for (const key of moved) {
      expect(key.previousOwner).toBe(before.get(key.key));
    }
  });

  it("excludes a crashed server from new primary assignments", () => {
    const service = new ClusterService();
    service.crashServer("alpha");
    const snapshot = service.getSnapshot();
    expect(snapshot.servers.find((server) => server.id === "alpha")?.status).toBe("crashed");
    expect(snapshot.keys.every((key) => key.primaryOwner !== "alpha")).toBe(true);
    expect(snapshot.ring.virtualNodes.every((vnode) => vnode.serverId !== "alpha")).toBe(true);
  });

  it("lets a recovered server receive keys again", () => {
    const service = new ClusterService();
    service.crashServer("beta");
    expect(service.listKeys().every((key) => key.primaryOwner !== "beta")).toBe(true);
    service.recoverServer("beta");
    const owned = service.listKeys().filter((key) => key.primaryOwner === "beta");
    expect(owned.length).toBeGreaterThan(0);
  });

  it("handles an empty cluster without inventing owners", () => {
    const service = new ClusterService({ seed: false });
    service.createKey("user_101");
    const placement = service.getPlacement("user_101");
    expect(placement.primaryOwner).toBeNull();
    expect(placement.replicaOwners).toEqual([]);
  });

  it("assigns every key to the only server in a one-server cluster", () => {
    const service = new ClusterService({ seed: false });
    service.addServer({ id: "solo", capacity: 1 });
    service.createKey("user_101");
    service.createKey("user_102");
    service.updateConfig({ replicationFactor: 3 });
    const keys = service.listKeys();
    expect(keys.every((key) => key.primaryOwner === "solo")).toBe(true);
    expect(keys.every((key) => key.replicaOwners.length === 1)).toBe(true);
  });

  it("compares modulo and consistent hashing with actual assignments after adding a server", () => {
    const service = new ClusterService();
    const result = service.runAddServerExperiment("delta");
    expect(result.keyCount).toBeGreaterThan(0);
    expect(result.modulo.keysMoved).toBeGreaterThan(result.consistent.keysMoved);
    expect(result.consistent.totalKeys).toBe(result.keyCount);
    expect(result.modulo.percentMoved).toBeGreaterThan(result.consistent.percentMoved);
  });

  it("changes distribution when virtual node count changes", () => {
    const service = new ClusterService();
    const before = service.getSnapshot().overview.virtualNodes;
    service.updateConfig({ virtualNodesPerServer: 50 });
    const after = service.getSnapshot();
    expect(after.overview.virtualNodes).toBeGreaterThan(before);
    expect(after.config.virtualNodesPerServer).toBe(50);
  });

  it("spreads keys across active servers instead of pinning them to one node", () => {
    const service = new ClusterService();
    const owners = new Set(service.listKeys().map((key) => key.primaryOwner));
    expect(owners.size).toBeGreaterThan(1);
    expect(service.listKeys().some((key) => key.primaryOwner === "beta")).toBe(true);
  });

  it("gives a higher-capacity server more virtual nodes", () => {
    const service = new ClusterService();
    const vnodes = service.getRing().virtualNodes;
    const gamma = vnodes.filter((vnode) => vnode.serverId === "gamma").length;
    const alpha = vnodes.filter((vnode) => vnode.serverId === "alpha").length;
    expect(gamma).toBe(alpha * 2);
  });
});
