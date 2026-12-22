import { api } from "../api";
import { formatNumber } from "../lib/colors";
import type { ClusterSnapshot, RedistributionStats } from "../types";

export function Comparison({
  snapshot,
  busy,
  run,
}: {
  snapshot: ClusterSnapshot;
  busy: boolean;
  run: (action: () => Promise<unknown>) => Promise<void>;
}) {
  const last = snapshot.lastRedistribution;

  return (
    <section className="panel fade-in p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-[0.22em] text-pink-300/80">Algorithm comparison</p>
          <h2 className="text-xl font-semibold">Modulo hashing vs consistent hashing</h2>
        </div>
        <button
          disabled={busy}
          onClick={() => run(() => api.addServerExperiment())}
          className="rounded-xl bg-gradient-to-r from-pink-500 to-purple-500 px-4 py-2 text-sm font-medium disabled:opacity-50"
        >
          Add one server and compare
        </button>
      </div>

      <p className="mb-4 text-sm text-[var(--muted)]">
        The experiment records every key owner, adds one physical server, then recounts remapped keys
        from the new assignments. Modulo hashing changes the divisor for almost every key. Consistent
        hashing moves only the keys whose clockwise successor changed.
      </p>

      {last ? (
        <div className="grid gap-3 md:grid-cols-2">
          <AlgoCard title="Consistent hashing" stats={last.consistent} accent="pink" />
          <AlgoCard title="Modulo hashing" stats={last.modulo} accent="purple" />
        </div>
      ) : (
        <p className="rounded-2xl border border-dashed border-[#2c2238] px-4 py-6 text-sm text-[var(--muted)]">
          No topology change has been measured yet. Add, remove, crash, or recover a server, or run
          the experiment.
        </p>
      )}

      {last && (
        <p className="mt-3 text-xs text-[var(--muted)]">Last measurement: {last.trigger}</p>
      )}

      <div className="mt-5 grid gap-3 md:grid-cols-2">
        <MiniDist
          title="Current consistent load"
          max={snapshot.comparison.consistent.distribution.maxLoad}
          stdDev={snapshot.comparison.consistent.distribution.stdDev}
        />
        <MiniDist
          title="Current modulo load"
          max={snapshot.comparison.modulo.distribution.maxLoad}
          stdDev={snapshot.comparison.modulo.distribution.stdDev}
        />
      </div>
    </section>
  );
}

function AlgoCard({
  title,
  stats,
  accent,
}: {
  title: string;
  stats: RedistributionStats;
  accent: "pink" | "purple";
}) {
  return (
    <article className="rounded-2xl border border-[#2c2238] bg-[#0d0a12] p-4">
      <p className={`text-sm ${accent === "pink" ? "text-pink-300" : "text-purple-300"}`}>{title}</p>
      <p className="mt-2 text-3xl font-semibold">{formatNumber(stats.percentMoved)}%</p>
      <p className="text-sm text-[var(--muted)]">of keys remapped</p>
      <dl className="mt-4 grid grid-cols-3 gap-2 text-sm">
        <div>
          <dt className="text-xs text-[var(--muted)]">Moved</dt>
          <dd>{stats.keysMoved}</dd>
        </div>
        <div>
          <dt className="text-xs text-[var(--muted)]">Unchanged</dt>
          <dd>{stats.keysUnchanged}</dd>
        </div>
        <div>
          <dt className="text-xs text-[var(--muted)]">Total</dt>
          <dd>{stats.totalKeys}</dd>
        </div>
      </dl>
    </article>
  );
}

function MiniDist({ title, max, stdDev }: { title: string; max: number; stdDev: number }) {
  return (
    <div className="rounded-2xl border border-[#2c2238] px-4 py-3 text-sm">
      <p className="text-[var(--muted)]">{title}</p>
      <p>
        Peak load {max} · σ {formatNumber(stdDev)}
      </p>
    </div>
  );
}
