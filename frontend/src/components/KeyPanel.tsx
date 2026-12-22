import { useMemo, useState } from "react";
import { api } from "../api";
import { formatHash } from "../lib/colors";
import type { ClusterSnapshot } from "../types";

export function KeyPanel({
  snapshot,
  busy,
  run,
}: {
  snapshot: ClusterSnapshot;
  busy: boolean;
  run: (action: () => Promise<unknown>) => Promise<void>;
}) {
  const [keyName, setKeyName] = useState("");
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) {
      return snapshot.keys;
    }
    return snapshot.keys.filter(
      (item) =>
        item.key.toLowerCase().includes(needle) ||
        (item.primaryOwner ?? "").toLowerCase().includes(needle),
    );
  }, [query, snapshot.keys]);

  return (
    <section className="panel fade-in p-5">
      <p className="text-xs uppercase tracking-[0.22em] text-pink-300/80">Key management</p>
      <h2 className="mb-4 text-xl font-semibold">Placement lookup</h2>

      <div className="mb-3 grid gap-2 sm:grid-cols-[1fr_auto_auto]">
        <input
          value={keyName}
          onChange={(event) => setKeyName(event.target.value)}
          placeholder="user_201"
          className="rounded-xl border border-[#2c2238] bg-[#0d0a12] px-3 py-2 text-sm outline-none focus:border-pink-400"
        />
        <button
          disabled={busy || !keyName.trim()}
          onClick={() =>
            run(async () => {
              await api.createKey(keyName.trim());
              setKeyName("");
            })
          }
          className="rounded-xl bg-pink-500/90 px-4 py-2 text-sm font-medium disabled:opacity-50"
        >
          Add key
        </button>
        <button
          disabled={busy}
          onClick={() => run(() => api.bulkKeys("user_", 25))}
          className="rounded-xl border border-[#2c2238] px-4 py-2 text-sm"
        >
          Generate 25
        </button>
      </div>

      <input
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Search keys or owners"
        className="mb-3 w-full rounded-xl border border-[#2c2238] bg-[#0d0a12] px-3 py-2 text-sm outline-none focus:border-purple-400"
      />

      <div className="max-h-[420px] overflow-auto rounded-2xl border border-[#2c2238]">
        <table className="w-full text-left text-sm">
          <thead className="sticky top-0 bg-[#16111d] text-xs uppercase tracking-wide text-[var(--muted)]">
            <tr>
              <th className="px-3 py-2">Key</th>
              <th className="px-3 py-2">Hash</th>
              <th className="px-3 py-2">Primary</th>
              <th className="px-3 py-2">Replicas</th>
              <th className="px-3 py-2">Previous</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {filtered.map((item) => (
              <tr key={item.key} className="border-t border-[#2c2238]">
                <td className="mono px-3 py-2">{item.key}</td>
                <td className="mono px-3 py-2 text-[var(--muted)]">0x{formatHash(item.hash)}</td>
                <td className="px-3 py-2">{item.primaryOwner ?? "none"}</td>
                <td className="px-3 py-2 text-[var(--muted)]">{item.replicaOwners.join(", ") || "none"}</td>
                <td className="px-3 py-2 text-[var(--muted)]">{item.previousOwner ?? "—"}</td>
                <td className="px-3 py-2 text-right">
                  <button
                    disabled={busy}
                    onClick={() => run(() => api.deleteKey(item.key))}
                    className="text-xs text-rose-300"
                  >
                    Delete
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
