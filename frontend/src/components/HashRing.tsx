import { useMemo, useState } from "react";
import { colorForServer, formatHash } from "../lib/colors";
import type { ClusterSnapshot, KeyPlacement, VirtualNode } from "../types";

const SIZE = 640;
const CENTER = SIZE / 2;
const RING_RADIUS = 236;
const KEY_RADIUS = 198;
const LABEL_RADIUS = 278;

interface HoverState {
  x: number;
  y: number;
  title: string;
  lines: string[];
}

function polar(hash: number, ringSize: number, radius: number) {
  const angle = (hash / ringSize) * Math.PI * 2 - Math.PI / 2;
  return {
    x: CENTER + Math.cos(angle) * radius,
    y: CENTER + Math.sin(angle) * radius,
    angle,
  };
}

export function HashRing({ snapshot }: { snapshot: ClusterSnapshot }) {
  const [hover, setHover] = useState<HoverState | null>(null);
  const serverIds = useMemo(
    () => snapshot.servers.map((server) => server.id).sort((a, b) => a.localeCompare(b)),
    [snapshot.servers],
  );
  const vnodeById = useMemo(() => {
    const map = new Map<string, VirtualNode>();
    for (const vnode of snapshot.ring.virtualNodes) {
      map.set(vnode.id, vnode);
    }
    return map;
  }, [snapshot.ring.virtualNodes]);

  const showKeys = snapshot.keys.length <= 180;
  const showConnections = snapshot.keys.length <= 80;

  return (
    <section className="panel fade-in p-5">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-[0.22em] text-pink-300/80">Hash ring</p>
          <h2 className="text-xl font-semibold">Clockwise ownership map</h2>
        </div>
        <p className="max-w-md text-sm text-[var(--muted)]">
          Positions come from MurmurHash3 on the backend. A key belongs to the first virtual node
          clockwise from its hash, wrapping at the top of the ring.
        </p>
      </div>

      <div className="relative mx-auto w-full max-w-[640px]">
        <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className="h-auto w-full">
          <circle
            cx={CENTER}
            cy={CENTER}
            r={RING_RADIUS}
            fill="none"
            stroke="#3b2d4d"
            strokeWidth="18"
          />
          <circle
            cx={CENTER}
            cy={CENTER}
            r={RING_RADIUS}
            fill="none"
            stroke="url(#ringGlow)"
            strokeWidth="2.5"
          />
          <defs>
            <linearGradient id="ringGlow" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#f472b6" />
              <stop offset="100%" stopColor="#c084fc" />
            </linearGradient>
          </defs>

          {showConnections &&
            snapshot.keys.map((key) => {
              const vnode = key.vnodeId ? vnodeById.get(key.vnodeId) : undefined;
              if (!vnode) {
                return null;
              }
              const from = polar(key.hash, snapshot.ring.size, KEY_RADIUS);
              const to = polar(vnode.hash, snapshot.ring.size, RING_RADIUS);
              return (
                <line
                  key={`link-${key.key}`}
                  x1={from.x}
                  y1={from.y}
                  x2={to.x}
                  y2={to.y}
                  stroke={colorForServer(vnode.serverId, serverIds)}
                  strokeOpacity="0.28"
                  strokeWidth="1"
                />
              );
            })}

          {snapshot.ring.virtualNodes.map((vnode) => {
            const point = polar(vnode.hash, snapshot.ring.size, RING_RADIUS);
            return (
              <circle
                key={vnode.id}
                cx={point.x}
                cy={point.y}
                r={snapshot.config.virtualNodesPerServer > 50 ? 3.2 : 4.4}
                fill={colorForServer(vnode.serverId, serverIds)}
                className="cursor-pointer"
                onMouseEnter={() =>
                  setHover({
                    x: point.x,
                    y: point.y,
                    title: vnode.id,
                    lines: [
                      `Physical server: ${vnode.serverId}`,
                      `Hash: ${vnode.hash} (0x${formatHash(vnode.hash)})`,
                      vnode.collisionSalt > 0 ? `Collision salt: ${vnode.collisionSalt}` : "No collision",
                    ],
                  })
                }
                onMouseLeave={() => setHover(null)}
              />
            );
          })}

          {showKeys &&
            snapshot.keys.map((key) => (
              <KeyDot
                key={key.key}
                item={key}
                ringSize={snapshot.ring.size}
                color={key.primaryOwner ? colorForServer(key.primaryOwner, serverIds) : "#94a3b8"}
                onHover={setHover}
              />
            ))}

          {snapshot.servers
            .filter((server) => server.status === "active")
            .map((server) => {
              const owned = snapshot.ring.virtualNodes.filter((vnode) => vnode.serverId === server.id);
              if (owned.length === 0) {
                return null;
              }
              const anchor = owned[0];
              if (!anchor) {
                return null;
              }
              const point = polar(anchor.hash, snapshot.ring.size, LABEL_RADIUS);
              return (
                <text
                  key={`label-${server.id}`}
                  x={point.x}
                  y={point.y}
                  textAnchor="middle"
                  fill={colorForServer(server.id, serverIds)}
                  fontSize="12"
                  fontFamily="IBM Plex Sans, sans-serif"
                >
                  {server.name}
                </text>
              );
            })}

          <text
            x={CENTER}
            y={CENTER - 8}
            textAnchor="middle"
            fill="#f6f1fb"
            fontSize="18"
            fontWeight="600"
          >
            {snapshot.overview.virtualNodes} vnodes
          </text>
          <text x={CENTER} y={CENTER + 16} textAnchor="middle" fill="#a89bb8" fontSize="12">
            {snapshot.overview.totalKeys} keys · RF {snapshot.overview.replicationFactor}
          </text>
        </svg>

        {hover && (
          <div
            className="pointer-events-none absolute z-10 min-w-44 rounded-xl border border-[#3b2d4d] bg-[#120e18]/95 px-3 py-2 text-xs shadow-xl"
            style={{
              left: `${(hover.x / SIZE) * 100}%`,
              top: `${(hover.y / SIZE) * 100}%`,
              transform: "translate(-50%, -120%)",
            }}
          >
            <p className="mono mb-1 font-medium text-pink-200">{hover.title}</p>
            {hover.lines.map((line) => (
              <p key={line} className="text-[var(--muted)]">
                {line}
              </p>
            ))}
          </div>
        )}
      </div>

      <div className="mt-4 flex flex-wrap gap-3">
        {snapshot.servers.map((server) => (
          <div key={server.id} className="flex items-center gap-2 text-sm text-[var(--muted)]">
            <span
              className="h-2.5 w-2.5 rounded-full"
              style={{ background: colorForServer(server.id, serverIds) }}
            />
            <span>
              {server.name}
              {server.status === "crashed" ? " (crashed)" : ""} · cap {server.capacity}
            </span>
          </div>
        ))}
        <div className="flex items-center gap-2 text-sm text-[var(--muted)]">
          <span className="h-2 w-2 rounded-full bg-white" />
          Key position
        </div>
      </div>
    </section>
  );
}

function KeyDot({
  item,
  ringSize,
  color,
  onHover,
}: {
  item: KeyPlacement;
  ringSize: number;
  color: string;
  onHover: (hover: HoverState | null) => void;
}) {
  const point = polar(item.hash, ringSize, KEY_RADIUS);
  return (
    <circle
      cx={point.x}
      cy={point.y}
      r="3.1"
      fill="#fff"
      stroke={color}
      strokeWidth="1.4"
      className="cursor-pointer"
      onMouseEnter={() =>
        onHover({
          x: point.x,
          y: point.y,
          title: item.key,
          lines: [
            `Hash: ${item.hash} (0x${formatHash(item.hash)})`,
            `Primary: ${item.primaryOwner ?? "none"}`,
            `Replicas: ${item.replicaOwners.join(", ") || "none"}`,
            item.previousOwner ? `Previous owner: ${item.previousOwner}` : "No previous owner",
          ],
        })
      }
      onMouseLeave={() => onHover(null)}
    />
  );
}
