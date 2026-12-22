import { api } from "../api";
import type { ClusterSnapshot } from "../types";

export function ReplicationPanel({
  snapshot,
  busy,
  run,
}: {
  snapshot: ClusterSnapshot;
  busy: boolean;
  run: (action: () => Promise<unknown>) => Promise<void>;
}) {
  const preview = snapshot.replication.placements.slice(0, 12);

  return (
    <section className="panel fade-in p-5">
      <p className="text-xs uppercase tracking-[0.22em] text-purple-300/80">Replication</p>
      <h2 className="mb-2 text-xl font-semibold">Replica placement</h2>
      <p className="mb-4 text-sm text-[var(--muted)]">{snapshot.replication.note}</p>

      <div className="mb-4 flex flex-wrap gap-2">
        {[1, 2, 3].map((factor) => (
          <button
            key={factor}
            disabled={busy}
            onClick={() => run(() => api.updateConfig({ replicationFactor: factor }))}
            className={`rounded-full border px-3 py-1 text-xs ${
              snapshot.config.replicationFactor === factor
                ? "border-purple-400 bg-purple-500/15 text-purple-100"
                : "border-[#2c2238] text-[var(--muted)]"
            }`}
          >
            RF {factor}
          </button>
        ))}
      </div>

      <div className="mb-4 grid gap-2 sm:grid-cols-3">
        {snapshot.replication.failureImpact.map((item) => (
          <div key={item.serverId} className="rounded-2xl border border-[#2c2238] bg-[#0d0a12] px-3 py-3 text-sm">
            <p className="font-medium">{item.serverId}</p>
            <p className="text-xs text-[var(--muted)]">{item.status}</p>
            <p className="mt-2">Primary keys: {item.keysAsPrimary}</p>
            <p>Replica membership: {item.keysAsReplica}</p>
          </div>
        ))}
      </div>

      <div className="overflow-auto rounded-2xl border border-[#2c2238]">
        <table className="w-full text-left text-sm">
          <thead className="bg-[#16111d] text-xs uppercase tracking-wide text-[var(--muted)]">
            <tr>
              <th className="px-3 py-2">Key</th>
              <th className="px-3 py-2">Primary</th>
              <th className="px-3 py-2">Replica set</th>
              <th className="px-3 py-2">Status</th>
            </tr>
          </thead>
          <tbody>
            {preview.map((item) => (
              <tr key={item.key} className="border-t border-[#2c2238]">
                <td className="mono px-3 py-2">{item.key}</td>
                <td className="px-3 py-2">{item.primaryOwner ?? "none"}</td>
                <td className="px-3 py-2">{item.replicaOwners.join(" → ") || "none"}</td>
                <td className="px-3 py-2 text-xs">
                  {item.underReplicated ? (
                    <span className="text-amber-300">
                      {item.assignedReplicas}/{item.requestedReplicas} assigned
                    </span>
                  ) : (
                    <span className="text-emerald-300">placed</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
