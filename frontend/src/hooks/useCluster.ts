import { useCallback, useEffect, useState } from "react";
import { io } from "socket.io-client";
import { api } from "../api";
import type { ClusterSnapshot } from "../types";

export function useCluster() {
  const [snapshot, setSnapshot] = useState<ClusterSnapshot | null>(null);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api
      .cluster()
      .then((data) => {
        if (!cancelled) {
          setSnapshot(data);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load cluster");
        }
      });

    const socket = io({ transports: ["websocket", "polling"] });
    socket.on("connect", () => setConnected(true));
    socket.on("disconnect", () => setConnected(false));
    socket.on("cluster:update", (data: ClusterSnapshot) => {
      setSnapshot(data);
    });

    return () => {
      cancelled = true;
      socket.close();
    };
  }, []);

  const run = useCallback(async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Request failed");
    } finally {
      setBusy(false);
    }
  }, []);

  return { snapshot, connected, error, busy, run, setError };
}
