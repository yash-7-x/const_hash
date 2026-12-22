import { Router, type NextFunction, type Request, type Response } from "express";
import { ClusterError } from "../cluster/errors.js";
import type { ClusterService } from "../cluster/clusterService.js";
import {
  addServerSchema,
  capacitySchema,
  configSchema,
  createKeySchema,
  experimentSchema,
  parseBody,
} from "./validation.js";

export function createApiRouter(service: ClusterService): Router {
  const router = Router();

  router.get("/health", (_req, res) => {
    res.json({
      status: "ok",
      service: "consistent-hashing-visualizer",
      timestamp: new Date().toISOString(),
    });
  });

  router.get("/cluster", (_req, res) => {
    res.json(service.getSnapshot());
  });

  router.get("/servers", (_req, res) => {
    res.json({ servers: service.listServers() });
  });

  router.post("/servers", (req, res) => {
    const body = parseBody(addServerSchema, req.body);
    const server = service.addServer(body);
    res.status(201).json({ server, cluster: service.getSnapshot() });
  });

  router.delete("/servers/:serverId", (req, res) => {
    service.removeServer(req.params.serverId);
    res.json({ cluster: service.getSnapshot() });
  });

  router.post("/servers/:serverId/crash", (req, res) => {
    const server = service.crashServer(req.params.serverId);
    res.json({ server, cluster: service.getSnapshot() });
  });

  router.post("/servers/:serverId/recover", (req, res) => {
    const server = service.recoverServer(req.params.serverId);
    res.json({ server, cluster: service.getSnapshot() });
  });

  router.patch("/servers/:serverId/capacity", (req, res) => {
    const body = parseBody(capacitySchema, req.body);
    const server = service.changeCapacity(req.params.serverId, body.capacity);
    res.json({ server, cluster: service.getSnapshot() });
  });

  router.get("/keys", (_req, res) => {
    res.json({ keys: service.listKeys() });
  });

  router.post("/keys", (req, res) => {
    const body = parseBody(createKeySchema, req.body);
    if (body.count !== undefined) {
      const created = service.createKeysBulk({
        prefix: body.prefix,
        count: body.count,
        start: body.start,
      });
      res.status(201).json({ created, cluster: service.getSnapshot() });
      return;
    }
    if (!body.key) {
      throw new ClusterError(400, "INVALID_KEY", "Provide a key or a bulk count");
    }
    const placement = service.createKey(body.key);
    res.status(201).json({ placement, cluster: service.getSnapshot() });
  });

  router.delete("/keys/:key", (req, res) => {
    service.deleteKey(decodeURIComponent(req.params.key));
    res.json({ cluster: service.getSnapshot() });
  });

  router.get("/keys/:key/placement", (req, res) => {
    const placement = service.getPlacement(decodeURIComponent(req.params.key));
    res.json({ placement });
  });

  router.get("/ring", (_req, res) => {
    res.json(service.getRing());
  });

  router.get("/distribution", (_req, res) => {
    const snapshot = service.getSnapshot();
    res.json(snapshot.distribution);
  });

  router.get("/comparison", (_req, res) => {
    const snapshot = service.getSnapshot();
    res.json({
      comparison: snapshot.comparison,
      lastRedistribution: snapshot.lastRedistribution,
    });
  });

  router.get("/replication", (_req, res) => {
    res.json(service.getSnapshot().replication);
  });

  router.patch("/config", (req, res) => {
    const body = parseBody(configSchema, req.body);
    const config = service.updateConfig(body);
    res.json({ config, cluster: service.getSnapshot() });
  });

  router.get("/events", (_req, res) => {
    res.json({ events: service.getEvents() });
  });

  router.post("/experiments/add-server", (req, res) => {
    const body = parseBody(experimentSchema, req.body);
    const result = service.runAddServerExperiment(body.serverId);
    res.json(result);
  });

  router.post("/experiments/reset", (_req, res) => {
    const snapshot = service.reset();
    res.json(snapshot);
  });

  return router;
}

export function errorHandler(
  error: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (error instanceof ClusterError) {
    res.status(error.status).json({ error: { code: error.code, message: error.message } });
    return;
  }
  if (error instanceof Error && "status" in error && typeof error.status === "number") {
    const code = "code" in error && typeof error.code === "string" ? error.code : "REQUEST_ERROR";
    res.status(error.status).json({ error: { code, message: error.message } });
    return;
  }
  console.error(error);
  res.status(500).json({ error: { code: "INTERNAL_ERROR", message: "Unexpected server error" } });
}
