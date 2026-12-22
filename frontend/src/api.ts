import type { ClusterSnapshot, ExperimentResult } from "./types";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
    ...init,
  });
  const body = (await response.json()) as T & { error?: { message: string } };
  if (!response.ok) {
    throw new Error(body.error?.message ?? `Request failed: ${response.status}`);
  }
  return body;
}

export const api = {
  cluster: () => request<ClusterSnapshot>("/api/cluster"),
  addServer: (payload: { id?: string; name?: string; capacity?: number }) =>
    request<{ cluster: ClusterSnapshot }>("/api/servers", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  removeServer: (serverId: string) =>
    request<{ cluster: ClusterSnapshot }>(`/api/servers/${serverId}`, { method: "DELETE" }),
  crashServer: (serverId: string) =>
    request<{ cluster: ClusterSnapshot }>(`/api/servers/${serverId}/crash`, { method: "POST" }),
  recoverServer: (serverId: string) =>
    request<{ cluster: ClusterSnapshot }>(`/api/servers/${serverId}/recover`, { method: "POST" }),
  changeCapacity: (serverId: string, capacity: number) =>
    request<{ cluster: ClusterSnapshot }>(`/api/servers/${serverId}/capacity`, {
      method: "PATCH",
      body: JSON.stringify({ capacity }),
    }),
  createKey: (key: string) =>
    request<{ cluster: ClusterSnapshot }>("/api/keys", {
      method: "POST",
      body: JSON.stringify({ key }),
    }),
  bulkKeys: (prefix: string, count: number) =>
    request<{ cluster: ClusterSnapshot }>("/api/keys", {
      method: "POST",
      body: JSON.stringify({ prefix, count }),
    }),
  deleteKey: (key: string) =>
    request<{ cluster: ClusterSnapshot }>(`/api/keys/${encodeURIComponent(key)}`, {
      method: "DELETE",
    }),
  updateConfig: (payload: { virtualNodesPerServer?: number; replicationFactor?: number }) =>
    request<{ cluster: ClusterSnapshot }>("/api/config", {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  addServerExperiment: () =>
    request<ExperimentResult>("/api/experiments/add-server", {
      method: "POST",
      body: JSON.stringify({}),
    }),
  reset: () => request<ClusterSnapshot>("/api/experiments/reset", { method: "POST" }),
};
