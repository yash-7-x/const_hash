import { formatNumber } from "../lib/colors";
import type { ClusterSnapshot } from "../types";

const CARDS: Array<{
  key: keyof ClusterSnapshot["overview"];
  label: string;
}> = [
  { key: "physicalServers", label: "Physical servers" },
  { key: "virtualNodes", label: "Virtual nodes" },
  { key: "totalKeys", label: "Total keys" },
  { key: "replicationFactor", label: "Replication factor" },
  { key: "activeServers", label: "Active servers" },
  { key: "keysRedistributed", label: "Keys redistributed" },
];

export function Overview({ snapshot }: { snapshot: ClusterSnapshot }) {
  return (
    <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
      {CARDS.map((card) => (
        <article key={card.key} className="panel fade-in px-4 py-4">
          <p className="text-xs uppercase tracking-[0.18em] text-[var(--muted)]">{card.label}</p>
          <p className="mt-2 text-3xl font-semibold text-pink-100">
            {formatNumber(snapshot.overview[card.key], 0)}
          </p>
        </article>
      ))}
    </section>
  );
}
