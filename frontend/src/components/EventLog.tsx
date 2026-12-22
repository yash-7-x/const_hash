import type { ClusterSnapshot } from "../types";

export function EventLog({ snapshot }: { snapshot: ClusterSnapshot }) {
  return (
    <section className="panel fade-in p-5">
      <p className="text-xs uppercase tracking-[0.22em] text-pink-300/80">Event log</p>
      <h2 className="mb-4 text-xl font-semibold">Topology and ownership history</h2>
      <div className="max-h-[420px] space-y-2 overflow-auto">
        {snapshot.events.map((event) => (
          <article key={event.id} className="rounded-xl border border-[#2c2238] bg-[#0d0a12] px-3 py-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs uppercase tracking-wide text-purple-300">{event.type.replaceAll("_", " ")}</p>
              <p className="mono text-[11px] text-[var(--muted)]">
                {new Date(event.timestamp).toLocaleTimeString()}
              </p>
            </div>
            <p className="mt-1 text-sm">{event.message}</p>
          </article>
        ))}
      </div>
    </section>
  );
}
