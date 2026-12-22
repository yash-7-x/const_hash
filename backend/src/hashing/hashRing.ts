import { RING_SIZE, murmur3_32, type Hasher } from "./murmur3.js";
import type { PhysicalServer, RingSnapshot, VirtualNode } from "./types.js";

const MAX_REHASH_ATTEMPTS = 10_000;

export interface HashRingOptions {
  hasher?: Hasher;
}

/**
 * Consistent hash ring.
 *
 * Physical servers are expanded into virtual nodes. Each virtual node occupies
 * a 32-bit position. A key is owned by the first virtual node clockwise from
 * the key's hash, wrapping from 2^32-1 back to 0.
 */
export class HashRing {
  private readonly hasher: Hasher;
  private virtualNodes: VirtualNode[] = [];
  private hashes: number[] = [];
  private activeServerIds: string[] = [];

  constructor(options: HashRingOptions = {}) {
    this.hasher = options.hasher ?? murmur3_32;
  }

  hash(input: string): number {
    return this.hasher(input) >>> 0;
  }

  rebuild(servers: PhysicalServer[], virtualNodesPerUnit: number): RingSnapshot {
    const occupied = new Set<number>();
    const nodes: VirtualNode[] = [];
    const active = servers
      .filter((server) => server.status === "active")
      .slice()
      .sort((a, b) => a.id.localeCompare(b.id));

    this.activeServerIds = active.map((server) => server.id);

    for (const server of active) {
      const vnodeCount = vnodeCountForServer(server.capacity, virtualNodesPerUnit);
      for (let index = 0; index < vnodeCount; index += 1) {
        const placed = this.placeVirtualNode(server.id, index, occupied);
        occupied.add(placed.hash);
        nodes.push(placed);
      }
    }

    nodes.sort((a, b) => {
      if (a.hash !== b.hash) {
        return a.hash - b.hash;
      }
      return a.id.localeCompare(b.id);
    });

    this.virtualNodes = nodes;
    this.hashes = nodes.map((node) => node.hash);
    return this.snapshot();
  }

  snapshot(): RingSnapshot {
    return {
      size: RING_SIZE,
      virtualNodes: this.virtualNodes.map((node) => ({ ...node })),
      activeServerIds: [...this.activeServerIds],
    };
  }

  getVirtualNodes(): VirtualNode[] {
    return this.virtualNodes.map((node) => ({ ...node }));
  }

  isEmpty(): boolean {
    return this.virtualNodes.length === 0;
  }

  /**
   * First virtual node clockwise from keyHash, wrapping around the ring.
   */
  findClockwiseVirtualNode(keyHash: number): VirtualNode | null {
    if (this.virtualNodes.length === 0) {
      return null;
    }
    const index = this.clockwiseIndex(keyHash);
    return this.virtualNodes[index] ?? null;
  }

  findPrimaryOwner(key: string): { hash: number; vnode: VirtualNode | null } {
    const hash = this.hash(key);
    return { hash, vnode: this.findClockwiseVirtualNode(hash) };
  }

  /**
   * Walk clockwise and collect distinct physical servers.
   * Two virtual nodes of the same physical server never count as two replicas.
   */
  findReplicaOwners(key: string, replicationFactor: number): {
    hash: number;
    primaryOwner: string | null;
    replicaOwners: string[];
    vnodeId: string | null;
  } {
    const hash = this.hash(key);
    if (this.virtualNodes.length === 0 || replicationFactor < 1) {
      return { hash, primaryOwner: null, replicaOwners: [], vnodeId: null };
    }

    const start = this.clockwiseIndex(hash);
    const owners: string[] = [];
    const seen = new Set<string>();
    let primaryVnodeId: string | null = null;

    for (let step = 0; step < this.virtualNodes.length; step += 1) {
      const vnode = this.virtualNodes[(start + step) % this.virtualNodes.length];
      if (!vnode) {
        continue;
      }
      if (seen.has(vnode.serverId)) {
        continue;
      }
      seen.add(vnode.serverId);
      owners.push(vnode.serverId);
      if (primaryVnodeId === null) {
        primaryVnodeId = vnode.id;
      }
      if (owners.length >= replicationFactor) {
        break;
      }
    }

    return {
      hash,
      primaryOwner: owners[0] ?? null,
      replicaOwners: owners,
      vnodeId: primaryVnodeId,
    };
  }

  clockwiseIndex(keyHash: number): number {
    const hashes = this.hashes;
    if (hashes.length === 0) {
      return -1;
    }

    let low = 0;
    let high = hashes.length;
    while (low < high) {
      const mid = (low + high) >>> 1;
      const value = hashes[mid];
      if (value === undefined || value < keyHash) {
        low = mid + 1;
      } else {
        high = mid;
      }
    }

    return low === hashes.length ? 0 : low;
  }

  private placeVirtualNode(
    serverId: string,
    index: number,
    occupied: Set<number>,
  ): VirtualNode {
    for (let salt = 0; salt < MAX_REHASH_ATTEMPTS; salt += 1) {
      const token = salt === 0 ? `${serverId}#vn${index}` : `${serverId}#vn${index}#c${salt}`;
      const hash = this.hash(token);
      if (!occupied.has(hash)) {
        return {
          id: `${serverId}#vn${index}`,
          serverId,
          index,
          hash,
          collisionSalt: salt,
        };
      }
    }

    let probe = this.hash(`${serverId}#vn${index}`);
    for (let i = 0; i < RING_SIZE; i += 1) {
      if (!occupied.has(probe)) {
        return {
          id: `${serverId}#vn${index}`,
          serverId,
          index,
          hash: probe,
          collisionSalt: -1,
        };
      }
      probe = (probe + 1) >>> 0;
    }

    throw new Error(`Unable to place virtual node ${serverId}#vn${index}: ring is full`);
  }
}

export function vnodeCountForServer(capacity: number, virtualNodesPerUnit: number): number {
  const safeCapacity = Number.isFinite(capacity) && capacity > 0 ? capacity : 1;
  const safeBase = Number.isFinite(virtualNodesPerUnit) && virtualNodesPerUnit > 0
    ? Math.floor(virtualNodesPerUnit)
    : 1;
  return Math.max(1, Math.round(safeCapacity * safeBase));
}
