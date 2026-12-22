import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { ClusterService } from "../src/cluster/clusterService.js";

function appWithFreshCluster() {
  const service = new ClusterService();
  return createApp(service);
}

describe("HTTP API", () => {
  it("returns health and a live cluster snapshot", async () => {
    const { app } = appWithFreshCluster();
    const health = await request(app).get("/api/health");
    expect(health.status).toBe(200);
    expect(health.body.status).toBe("ok");

    const cluster = await request(app).get("/api/cluster");
    expect(cluster.status).toBe(200);
    expect(cluster.body.overview.totalKeys).toBe(cluster.body.keys.length);
    expect(cluster.body.durabilityDisclaimer).toMatch(/does not copy, recover, or durably store data/);
  });

  it("creates, places, and deletes a key using backend hashing", async () => {
    const { app } = appWithFreshCluster();
    const created = await request(app).post("/api/keys").send({ key: "session_9" });
    expect(created.status).toBe(201);
    expect(created.body.placement.hash).toBeGreaterThanOrEqual(0);
    expect(created.body.placement.primaryOwner).toBeTruthy();

    const placement = await request(app).get("/api/keys/session_9/placement");
    expect(placement.body.placement.primaryOwner).toBe(created.body.placement.primaryOwner);

    const removed = await request(app).delete("/api/keys/session_9");
    expect(removed.status).toBe(200);
  });

  it("rejects invalid input", async () => {
    const { app } = appWithFreshCluster();
    const badKey = await request(app).post("/api/keys").send({ key: "bad key" });
    expect(badKey.status).toBe(400);

    const badRf = await request(app).patch("/api/config").send({ replicationFactor: 9 });
    expect(badRf.status).toBe(400);
  });

  it("runs the add-server experiment with real remap counts", async () => {
    const { app } = appWithFreshCluster();
    const result = await request(app).post("/api/experiments/add-server").send({ serverId: "delta" });
    expect(result.status).toBe(200);
    expect(result.body.consistent.keysMoved).toBeGreaterThanOrEqual(0);
    expect(result.body.modulo.keysMoved).toBeGreaterThan(result.body.consistent.keysMoved);
  });
});
