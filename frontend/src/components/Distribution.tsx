import { colorForServer, formatNumber } from "../lib/colors";
import type { ClusterSnapshot, LoadStats } from "../types";

export function Distribution({ snapshot }: { snapshot: ClusterSnapshot }) {
  const serverIds = snapshot.servers.map((server) => server.id);
  return (
    <section className="panel fade-in p-5">
      <p className="text-xs uppercase tracking-[0.22em] text-purple-300/80">Distribution</p>
      <h2 className="mb-4 text-xl font-semibold">Load across active servers</h2>
      <LoadBars title="Consistent hashing" stats={snapshot.distribution.consistent} serverIds={serverIds} />
      <div className="mt-5">
        <LoadBars title="Modulo hashing" stats={snapshot.distribution.modulo} serverIds={serverIds} />
      </div>
    </section>
  );
}

function LoadBars({
  title,
  stats,
  serverIds,
}: {
  title: string;
  stats: LoadStats;
  serverIds: string[];
}) {
  const ids = Object.keys(stats.perServer);
  const imbalance = stats.meanLoad === 0 ? 0 : stats.stdDev / stats.meanLoad;

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
        <h3 className="font-medium">{title}</h3>
        <p className="text-xs text-[var(--muted)]">
          max {stats.maxLoad} · min {stats.minLoad} · σ {formatNumber(stats.stdDev)} · CV{" "}
          {formatNumber(imbalance)}
        </p>
      </div>
      <div className="space-y-2">
        {ids.map((id) => {
          const count = stats.perServer[id] ?? 0;
          const percent = stats.loadPercent[id] ?? 0;
          const hot = stats.maxServerId === id && stats.maxLoad !== stats.minLoad;
          return (
            <div key={`${title}-${id}`}>
              <div className="mb-1 flex justify-between text-xs">
                <span>{id}</span>
                <span className={hot ? "text-pink-300" : "text-[var(--muted)]"}>
                  {count} keys · {formatNumber(percent)}%
                  {hot ? " · highest load" : ""}
                </span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-[#0d0a12]">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width: `${Math.max(percent, count > 0 ? 2 : 0)}%`,
                    background: colorForServer(id, serverIds),
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
