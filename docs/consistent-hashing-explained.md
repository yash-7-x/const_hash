# Consistent hashing, worked examples

This note walks through the algorithms implemented by the backend. The numbers below are produced by the same MurmurHash3 function and ring rules used at runtime.

## 1. Why partitioning exists

A key-value service that keeps every key on every machine does not scale writes or storage. **Sharding** splits the key space so each server owns a subset of keys.

The two educational strategies in this project are:

1. **Modulo hashing**: `serverIndex = hash(key) % N`
2. **Consistent hashing**: place servers and keys on a ring, then walk clockwise

Both are placement algorithms. Neither one, by itself, copies bytes between machines.

## 2. The hash function

The simulator uses **MurmurHash3 x86 32-bit**. It is deterministic: the same string always maps to the same unsigned integer in `[0, 2^32)`.

FNV-1a was rejected after measurement. Sequential labels such as `alpha#vn0` and `alpha#vn1` produced almost equally spaced hashes, so every key collapsed onto one physical server. MurmurHash3 avalanches those labels across the ring.

Example runtime values from a seeded cluster:

| Input | Hash |
| --- | --- |
| `user_101` | `1081470349` |
| `order_101` | `2398143879` |
| `alpha#vn0` | `2620285296` |
| `beta#vn0` | `4215045112` |

## 3. Modulo hashing

Active servers are sorted by id. For three servers `[alpha, beta, gamma]`:

```
serverIndex = hash(key) % 3
owner = sortedActiveServers[serverIndex]
```

If `hash("user_101") % 3 = 1`, the owner is `beta`.

When a fourth server is added, the formula becomes `hash(key) % 4`. Most keys change remainder, so most keys change owner. That is the redistribution problem this lab measures.

Crashed servers are excluded from the active list, so a crash also changes `N` and remaps heavily.

## 4. The hash ring

The ring is the integer circle `0 ... 2^32-1`. After `2^32-1`, the next position is `0`.

Construction:

1. Ignore crashed servers.
2. For each active server, create `round(capacity * virtualNodesPerServer)` virtual nodes, with a minimum of 1.
3. Hash each virtual node label, for example `alpha#vn0`.
4. If that position is occupied, rehash `alpha#vn0#c1`, then `#c2`, and so on.
5. If rehashing still collides, probe `hash + 1`, `hash + 2`, wrapping the 32-bit space.
6. Sort virtual nodes by hash.

A key `K` is placed as follows:

1. Compute `h = hash(K)`.
2. Find the first virtual node whose position is `>= h`.
3. If none exists, wrap around to the first virtual node on the ring.
4. The owner is the physical server behind that virtual node.

### Worked wraparound

Suppose the ring contains only:

| Virtual node | Position |
| --- | --- |
| `a#vn0` | 10 |
| `b#vn0` | 50 |

- Key hash `40` walks clockwise to `50`, owner `b`.
- Key hash `50` lands on `b#vn0`, owner `b`.
- Key hash `99` finds no node `>= 99`, wraps to `10`, owner `a`.

The automated tests inject a fake hasher so these positions are exact.

## 5. Virtual nodes

One point per physical server makes the ring lumpy. A server can own a huge arc by chance.

**Virtual nodes** give each physical server many positions. With 50 vnodes, each server owns 50 smaller arcs, and the union of those arcs is usually closer to an even share.

The UI presets are 1, 10, 50, and 100 virtual nodes per unit of capacity.

### Weighted allocation

Physical servers may have different capacities. The backend uses:

```
vnodeCount = max(1, round(capacity * virtualNodesPerServer))
```

Seed cluster:

- `alpha` capacity 1 → 10 vnodes
- `beta` capacity 1 → 10 vnodes
- `gamma` capacity 2 → 20 vnodes

`gamma` therefore occupies about twice as much of the ring and should receive about twice as many keys, assuming the hash is well mixed.

### Limitations of weighting

- Vnode counts are integers, so capacity `1.5` with 10 base vnodes becomes 15, while capacity `1.04` still rounds to 10.
- More vnodes improve average balance; they do not eliminate hot keys.
- Capacity is a placement weight, not measured CPU, disk, or QPS.
- A crashed server contributes zero vnodes, regardless of capacity.
- Weighting changes placement only. It does not migrate stored values.

## 6. Replication

Replication factor `RF` is 1, 2, or 3.

For a key:

1. Find the primary owner by the clockwise rule.
2. Continue walking clockwise.
3. Add a physical server only if it is not already in the replica set.
4. Stop at `RF` distinct servers, or when the ring has been fully walked.

Two virtual nodes of `alpha` never count as two replicas.

If the cluster has fewer active servers than `RF`, the key is **under-replicated**. The UI shows `assigned/requested`. The simulator does not invent extra servers.

This is **replica placement**, not durable replication. The project never writes key payloads to disk, never ships logs, and never repairs missing copies.

## 7. Node failure

Crash removes a server's virtual nodes from the active ring. Keys that pointed at those nodes walk further clockwise to the next live server.

Recovery puts the virtual nodes back. Some keys return to the recovered server because that server is once again the first clockwise owner.

Neither transition proves that data was recovered. If a real store lost the crashed node's disk, the new owner would still be empty until a repair process copied the missing keys.

Remove deletes the server entirely. Add inserts a new server and its virtual nodes, which steals only the arcs immediately counter-clockwise of those new points.

## 8. Redistribution math

Before and after every topology change the backend snapshots:

```
owner(key) for every key
```

Then:

```
moved = count of keys whose owner changed
unchanged = total - moved
percentMoved = moved / total * 100
```

Load stats use the post-change assignment:

- per-server key count
- load percentage
- maximum load
- minimum load
- population standard deviation of server load

The same keys are also assigned with modulo hashing so the two algorithms can be compared on identical input.

### Add-server experiment

`POST /api/experiments/add-server` records assignments, adds one capacity-1 server, and returns moved-key counts for both algorithms. With dozens of keys, modulo hashing typically remaps a large majority. Consistent hashing typically remaps a minority, near `1/N` of keys when moving from `N-1` to `N` equal servers, though vnode randomness makes the exact fraction vary.

## 9. Collision handling

32-bit hashes can collide. The ring never places two virtual nodes on the same integer if it can avoid it:

1. Rehash with a deterministic salt.
2. Linear probe as a last resort.
3. Sort ties by virtual-node id, which is unique.

The same cluster always rebuilds to the same positions.

## 10. What this lab does not do

- No durable storage engine
- No hinted handoff or read repair
- No network partitions between real processes
- No cryptographic hashing
- No guarantee that a recovered server still holds old values

Use it to see *where keys would go*. Do not treat ownership as proof of durability.
