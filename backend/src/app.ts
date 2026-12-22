import cors from "cors";
import express from "express";
import { createApiRouter, errorHandler } from "./api/routes.js";
import { ClusterService } from "./cluster/clusterService.js";

export function createApp(service = new ClusterService()): {
  app: express.Express;
  service: ClusterService;
} {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: "1mb" }));
  app.use("/api", createApiRouter(service));
  app.use(errorHandler);
  return { app, service };
}
