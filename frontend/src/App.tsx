import { Comparison } from "./components/Comparison";
import { Distribution } from "./components/Distribution";
import { EventLog } from "./components/EventLog";
import { HashRing } from "./components/HashRing";
import { KeyPanel } from "./components/KeyPanel";
import { Overview } from "./components/Overview";
import { ReplicationPanel } from "./components/ReplicationPanel";
import { ServerPanel } from "./components/ServerPanel";
import { useCluster } from "./hooks/useCluster";
import { api } from "./api";

export default function App() {
  const { snapshot, connected, error, busy, run } = useCluster();

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6">
      <header className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs uppercase tracking-[0.28em] text-pink-300">Distributed systems lab</p>
          <h1 className="mt-1 text-3xl font-semibold sm:text-4xl">Consistent Hashing Visualizer</h1>
          <p className="mt-2 max-w-2xl text-sm text-[var(--muted)]">
            Live placement engine for modulo hashing, consistent hashing, virtual nodes, replication
            factor, and failure handling. Every metric on this page is calculated by the backend.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`rounded-full px-3 py-1 text-xs ${
              connected ? "bg-emerald-500/15 text-emerald-300" : "bg-amber-500/15 text-amber-200"
            }`}
          >
            {connected ? "Socket connected" : "Socket disconnected"}
          </span>
          <button
            disabled={busy}
            onClick={() => run(() => api.reset())}
            className="rounded-xl border border-[#2c2238] px-3 py-2 text-sm"
          >
            Reset cluster
          </button>
        </div>
      </header>

      {error && (
        <div className="mb-4 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-100">
          {error}
        </div>
      )}

      {!snapshot ? (
        <div className="panel px-5 py-10 text-[var(--muted)]">Loading cluster state from the backend…</div>
      ) : (
        <div className="space-y-5">
          <div className="rounded-2xl border border-amber-400/20 bg-amber-400/8 px-4 py-3 text-sm text-amber-100">
            {snapshot.durabilityDisclaimer}
          </div>
          <Overview snapshot={snapshot} />
          <div className="grid gap-5 xl:grid-cols-[1.15fr_0.85fr]">
            <HashRing snapshot={snapshot} />
            <ServerPanel snapshot={snapshot} busy={busy} run={run} />
          </div>
          <div className="grid gap-5 xl:grid-cols-2">
            <KeyPanel snapshot={snapshot} busy={busy} run={run} />
            <Distribution snapshot={snapshot} />
          </div>
          <Comparison snapshot={snapshot} busy={busy} run={run} />
          <div className="grid gap-5 xl:grid-cols-[1.1fr_0.9fr]">
            <ReplicationPanel snapshot={snapshot} busy={busy} run={run} />
            <EventLog snapshot={snapshot} />
          </div>
        </div>
      )}
    </div>
  );
}
