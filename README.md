# Consistent Hashing Visualizer

Educational distributed-systems lab that implements **real** hash-based placement in a Node.js backend and visualizes the results in a React dashboard.

The project demonstrates:

- traditional modulo hashing
- consistent hashing on a ring
- virtual nodes
- weighted capacity
- key redistribution after topology changes
- replication-factor placement
- node crashes and recovery
- load balance statistics

Every number in the UI comes from backend calculations. The dashboard does not invent metrics.

> **Placement is not durability.** This simulator decides *which servers should own a key*. It does not store payloads, replicate bytes, or recover lost disks. A crash changes ownership; it does not prove that data survived.

## Problem statement

A single machine cannot hold every key of a growing key-value workload. The system must **shard**: map each key to one or more servers.

The mapping function determines:

- how evenly keys spread
- how many keys move when a server is added or removed
- what happens when a server crashes

This lab lets you change the topology and watch those effects on actual key assignments.

## Sharding

Sharding splits the key space across physical servers. Clients (or a coordinator) hash the key and contact the owner.

Two classic strategies are implemented here:

| Strategy | Rule | Typical remap when N changes |
| --- | --- | --- |
| Modulo hashing | `hash(key) % N` | Most keys move |
| Consistent hashing | first vnode clockwise on a ring | About `K/N` keys move |

## Modulo hashing

Active servers are sorted by id so the mapping is deterministic:

```text
serverIndex = hash(key) % numberOfActiveServers
owner = activeServers[serverIndex]
```

Adding or removing a server changes the modulus. Remainders jump, and most keys change owner. That is simple to implement and expensive to rebalance.

Crashed servers are excluded from the active list, so a crash also changes `N`.

## Consistent hashing

Servers and keys are hashed onto a circular 32-bit space `[0, 2^32)`. A key belongs to the first server position found by walking clockwise from the key hash. If the walk passes `2^32-1`, it wraps to `0`.

When a server joins, it takes only the keys that now find one of its positions first. Other keys keep their owners.

## Hash ring

The backend `HashRing` class:

1. Hashes each virtual-node label with MurmurHash3.
2. Resolves collisions by deterministic rehashing, then linear probing.
3. Sorts virtual nodes by position.
4. Binary-searches the clockwise successor for each key.

Physical servers never sit on the ring as a single point unless virtual-node count is 1. Each virtual node stores the physical server id it represents.

MurmurHash3 is used because FNV-1a clustered sequential labels such as `alpha#vn0` / `alpha#vn1` and pinned every key to one server. The hash remains deterministic.

## Virtual nodes

One token per server produces uneven arcs. Virtual nodes give each physical server many tokens.

Presets: **1, 10, 50, 100** virtual nodes per unit of capacity.

### Weighted allocation

```text
vnodeCount(server) = max(1, round(capacity * virtualNodesPerServer))
```

The seed cluster gives `gamma` capacity `2`, so it receives twice as many ring positions as `alpha` or `beta`.

**Limitations**

- Counts are integers, so fractional capacities round.
- Virtual nodes improve average balance; they do not remove hot keys.
- Capacity is a placement weight, not live CPU or disk telemetry.
- Crashed servers contribute zero virtual nodes.
- Changing weights updates placement only. It does not migrate stored values.

See [docs/consistent-hashing-explained.md](docs/consistent-hashing-explained.md) for worked wraparound and collision examples.

## Replication

Replication factor is 1, 2, or 3.

For each key the backend:

1. Finds the primary owner.
2. Walks clockwise.
3. Adds the next **distinct physical server**.
4. Stops at RF replicas or when the ring is exhausted.

Two virtual nodes of the same server never count as two replicas. If fewer active servers exist than RF, the key is marked under-replicated.

Replica lists are placement simulations.

## Node failure

| Action | Ring effect | Data claim |
| --- | --- | --- |
| Crash | Server vnodes leave the active ring; keys move clockwise | Ownership changed; lost data is not restored |
| Recover | Server vnodes return; some keys move back | Rejoining does not reload a wiped disk |
| Remove | Server is deleted | Same placement-only semantics |
| Add | New vnodes steal adjacent arcs | New owner is responsible for those keys going forward |

## Redistribution

Before and after every topology change the backend compares actual assignments and reports:

- total keys
- keys moved / unchanged
- percentage moved
- per-server counts and load percentage
- max load, min load
- population standard deviation of server load

The same comparison is computed for modulo hashing.

`POST /api/experiments/add-server` adds one server and returns both remap counts.

## Architecture

```mermaid
flowchart LR
  UI[React dashboard] -->|REST| API[Express API]
  UI -->|Socket.IO| RT[Realtime updates]
  API --> SVC[ClusterService]
  RT --> SVC
  SVC --> RING[HashRing]
  SVC --> MOD[ModuloHasher]
  SVC --> STATS[Load and redistribution stats]
  RING --> HASH[MurmurHash3]
  MOD --> HASH
```

Backend layout:

```text
backend/src/hashing     ring, modulo, MurmurHash3
backend/src/cluster     servers, keys, events, topology
backend/src/analysis    load and remap statistics
backend/src/api         validation and routes
```

The hashing engine has no Express or React dependency.

## Project structure

```text
frontend/          React + Vite + Tailwind dashboard
backend/           Express + Socket.IO placement engine
docs/              worked hashing notes
docker-compose.yml
README.md
```

## API

Base URL: `http://localhost:4000`

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/health` | Liveness |
| GET | `/api/cluster` | Full dashboard snapshot |
| GET | `/api/servers` | List servers |
| POST | `/api/servers` | Add server `{ id?, name?, capacity? }` |
| DELETE | `/api/servers/:serverId` | Remove server |
| POST | `/api/servers/:serverId/crash` | Crash server |
| POST | `/api/servers/:serverId/recover` | Recover server |
| PATCH | `/api/servers/:serverId/capacity` | `{ capacity }` |
| GET | `/api/keys` | List keys with placement |
| POST | `/api/keys` | Create `{ key }` or bulk `{ prefix, count, start? }` |
| DELETE | `/api/keys/:key` | Delete key |
| GET | `/api/keys/:key/placement` | Hash, owner, replicas |
| GET | `/api/ring` | Virtual-node positions |
| GET | `/api/distribution` | Consistent and modulo load |
| GET | `/api/comparison` | Algorithm comparison |
| GET | `/api/replication` | Replica placement |
| PATCH | `/api/config` | `{ virtualNodesPerServer?, replicationFactor? }` |
| GET | `/api/events` | Event log |
| POST | `/api/experiments/add-server` | Add one server and compare remaps |
| POST | `/api/experiments/reset` | Restore the seed cluster |

Socket.IO emits `cluster:update` with the same snapshot as `GET /api/cluster`.

Errors use `{ "error": { "code", "message" } }` with 4xx status codes.

## Installation

Requirements: Node.js 20+ and npm.

```bash
npm install
```

If npm blocks native install scripts, approve esbuild so Vite and tsx can run:

```bash
npm install-scripts approve esbuild
```

## Local execution

From the repository root:

```bash
npm run dev
```

- Dashboard: http://localhost:5173
- API: http://localhost:4000/api/health

Or run the processes separately:

```bash
npm run dev:backend
npm run dev:frontend
```

The Vite dev server proxies `/api` and `/socket.io` to port 4000.

## Testing

```bash
npm test
npm run typecheck
npm run lint
```

Backend tests cover deterministic hashing, ring construction, clockwise assignment, wraparound, add/remove, virtual nodes, collisions, weighted vnodes, redistribution math, modulo hashing, replication, crash/recover, empty clusters, one-server clusters, and RF larger than the cluster.

## Docker

```bash
docker compose up --build
```

- Dashboard: http://localhost:8080
- API: http://localhost:4000

Docker Desktop must be running. If the engine is unavailable, use the local Node instructions above.

## Known limitations

- In-memory state only; restarting the backend restores the seed cluster.
- No durable storage, replication log, or anti-entropy.
- MurmurHash3 is not cryptographic.
- 32-bit ring collisions are possible; they are handled, not impossible.
- Weighted vnodes approximate capacity; they do not measure live load.
- The UI draws ownership lines only for modest key counts so the SVG stays readable.
- Crash and recover change placement; they do not copy or restore key payloads.

## Production considerations

A production key-value store would still need:

- durable storage on each node
- membership and failure detection
- hinted handoff, read repair, or Merkle anti-entropy
- client retry and idempotency
- authentication and authorization
- multi-datacenter replica placement
- careful rebalancing that copies data before ownership is advertised

Consistent hashing answers *where a key should live*. It does not by itself make the data durable.
