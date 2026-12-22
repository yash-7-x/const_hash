import { useState } from "react";
import { api } from "../api";
import { colorForServer } from "../lib/colors";
import type { ClusterSnapshot } from "../types";

export function ServerPanel({
  snapshot,
  busy,
  run,
}: {
  snapshot: ClusterSnapshot;
  busy: boolean;
  run: (action: () => Promise<unknown>) => Promise<void>;
}) {
  const [serverId, setServerId] = useState("");
  const [capacity, setCapacity] = useState("1");
  const serverIds = snapshot.servers.map((server) => server.id);

  return (
    <section className="panel fade-in p-5">
      <p className="text-xs uppercase tracking-[0.22em] text-purple-300/80">Server management</p>
      <h2 className="mb-4 text-xl font-semibold">Topology controls</h2>

      <div className="mb-4 grid gap-2 sm:grid-cols-[1fr_90px_auto]">
        <input
          value={serverId}
          onChange={(event) => setServerId(event.target.value)}
          placeholder="server id (optional)"
          className="rounded-xl border border-[#2c2238] bg-[#0d0a12] px-3 py-2 text-sm outline-none focus:border-pink-400"
        />
        <input
          value={capacity}
          onChange={(event) => setCapacity(event.target.value)}
          placeholder="capacity"
          className="rounded-xl border border-[#2c2238] bg-[#0d0a12] px-3 py-2 text-sm outline-none focus:border-pink-400"
        />
        <button
          disabled={busy}
          onClick={() =>
            run(async () => {
              await api.addServer({
                id: serverId.trim() || undefined,
                capacity: Number(capacity) || 1,
              });
              setServerId("");
            })
          }
          className="rounded-xl bg-gradient-to-r from-pink-500 to-purple-500 px-4 py-2 text-sm font-medium disabled:opacity-50"
        >
          Add server
        </button>
      </div>

      <div className="mb-4 flex flex-wrap gap-2">
        {[1, 10, 50, 100].map((count) => (
          <button
            key={count}
            disabled={busy}
            onClick={() => run(() => api.updateConfig({ virtualNodesPerServer: count }))}
            className={`rounded-full border px-3 py-1 text-xs ${
              snapshot.config.virtualNodesPerServer === count
                ? "border-pink-400 bg-pink-500/15 text-pink-100"
                : "border-[#2c2238] text-[var(--muted)]"
            }`}
          >
            {count} vnode{count === 1 ? "" : "s"}
          </button>
        ))}
      </div>

      <div className="space-y-3">
        {snapshot.servers.map((server) => (
          <article key={server.id} className="rounded-2xl border border-[#2c2238] bg-[#0d0a12] p-3">
            <div className="mb-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ background: colorForServer(server.id, serverIds) }}
                />
                <div>
                  <p className="font-medium">{server.name}</p>
                  <p className="mono text-xs text-[var(--muted)]">
                    {server.id} · {server.status} · capacity {server.capacity}
                  </p>
                </div>
              </div>
              <span
                className={`rounded-full px-2 py-0.5 text-xs ${
                  server.status === "active"
                    ? "bg-emerald-500/15 text-emerald-300"
                    : "bg-rose-500/15 text-rose-300"
                }`}
              >
                {server.status}
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                disabled={busy || server.status === "crashed"}
                onClick={() => run(() => api.crashServer(server.id))}
                className="rounded-lg border border-[#2c2238] px-2.5 py-1 text-xs disabled:opacity-40"
              >
                Crash
              </button>
              <button
                disabled={busy || server.status === "active"}
                onClick={() => run(() => api.recoverServer(server.id))}
                className="rounded-lg border border-[#2c2238] px-2.5 py-1 text-xs disabled:opacity-40"
              >
                Recover
              </button>
              <button
                disabled={busy}
                onClick={() => {
                  const next = window.prompt(`Capacity for ${server.id}`, String(server.capacity));
                  if (!next) {
                    return;
                  }
                  void run(() => api.changeCapacity(server.id, Number(next)));
                }}
                className="rounded-lg border border-[#2c2238] px-2.5 py-1 text-xs"
              >
                Change capacity
              </button>
              <button
                disabled={busy}
                onClick={() => run(() => api.removeServer(server.id))}
                className="rounded-lg border border-rose-500/30 px-2.5 py-1 text-xs text-rose-200"
              >
                Remove
              </button>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
