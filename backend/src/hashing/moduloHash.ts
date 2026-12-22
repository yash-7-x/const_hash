import { murmur3_32, type Hasher } from "./murmur3.js";
import type { PhysicalServer } from "./types.js";

export interface ModuloPlacement {
  key: string;
  hash: number;
  serverIndex: number | null;
  primaryOwner: string | null;
}

/**
 * Traditional partitioned hashing:
 *   serverIndex = hash(key) % numberOfServers
 *
 * Active servers are sorted by id so the mapping is deterministic.
 * Adding or removing a server changes the modulus and remaps most keys.
 */
export class ModuloHasher {
  private readonly hasher: Hasher;

  constructor(hasher: Hasher = murmur3_32) {
    this.hasher = hasher;
  }

  hash(input: string): number {
    return this.hasher(input) >>> 0;
  }

  activeServers(servers: PhysicalServer[]): PhysicalServer[] {
    return servers
      .filter((server) => server.status === "active")
      .slice()
      .sort((a, b) => a.id.localeCompare(b.id));
  }

  assign(key: string, servers: PhysicalServer[]): ModuloPlacement {
    const hash = this.hash(key);
    const active = this.activeServers(servers);
    if (active.length === 0) {
      return { key, hash, serverIndex: null, primaryOwner: null };
    }
    const serverIndex = hash % active.length;
    const owner = active[serverIndex];
    return {
      key,
      hash,
      serverIndex,
      primaryOwner: owner?.id ?? null,
    };
  }

  assignAll(keys: string[], servers: PhysicalServer[]): Record<string, string | null> {
    const result: Record<string, string | null> = {};
    for (const key of keys) {
      result[key] = this.assign(key, servers).primaryOwner;
    }
    return result;
  }
}
