import { createServer } from "node:http";
import { Server } from "socket.io";
import { createApp } from "./app.js";
import { ClusterService } from "./cluster/clusterService.js";

const port = Number(process.env.PORT ?? 4000);
const service = new ClusterService();
const { app } = createApp(service);
const httpServer = createServer(app);

const io = new Server(httpServer, {
  cors: {
    origin: process.env.CORS_ORIGIN ?? "*",
  },
});

io.on("connection", (socket) => {
  socket.emit("cluster:update", service.getSnapshot());
});

service.onChange((snapshot) => {
  io.emit("cluster:update", snapshot);
});

httpServer.listen(port, () => {
  console.log(`Consistent hashing backend listening on http://localhost:${port}`);
});
