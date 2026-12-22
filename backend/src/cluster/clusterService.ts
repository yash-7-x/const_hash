import { computeLoadStats, computeRedistribution } from "../analysis/stats.js";
import { HashRing } from "../hashing/hashRing.js";
import { ModuloHasher } from "../hashing/moduloHash.js";
import type { Hasher } from "../hashing/murmur3.js";
import type { KeyPlacement, PhysicalServer } from "../hashing/types.js";
import { ClusterError } from "./errors.js";
import type {
  ClusterConfig,
  ClusterEvent,
  ClusterEventType,
  ClusterSnapshot,
  ExperimentResult,
  ReplicationView,
  StoredKey,
} from "./types.js";

const MAX_EVENTS = 250;
const SERVER_ID_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/;
const KEY_PATTERN = /^[\w.:-]{1,128}$/;

const DURABILITY_DISCLAIMER =
  "This project simulates key placement and replica selection on a hash ring. Changing ownership does not copy, recover, or durably store data.";

export interface ClusterServiceOptions {
  hasher?: Hasher;
  seed?: boolean;
}

export class ClusterService {
  private readonly ring: HashRing;
  private readonly modulo: ModuloHasher;
  private servers: PhysicalServer[] = [];
  private keys = new Map<string, StoredKey>();
  private previousOwners = new Map<string, string | null>();
  private events: ClusterEvent[] = [];
  private eventSeq = 0;
  private config: ClusterConfig = {
    virtualNodesPerServer: 10,
    replicationFactor: 2,
  };
  private lastRedistribution: ClusterSnapshot["lastRedistribution"] = null;
  private listeners = new Set<(snapshot: ClusterSnapshot) => void>();

  constructor(options: ClusterServiceOptions = {}) {
    this.ring = new HashRing({ hasher: options.hasher });
    this.modulo = new ModuloHasher(options.hasher);
    if (options.seed !== false) {
      this.reset("Initial seed cluster");
    } else {
      this.rebuildRing();
    }
  }

  onChange(listener: (snapshot: ClusterSnapshot) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  getSnapshot(): ClusterSnapshot {
    const keys = this.listKeyPlacements();
    const consistentAssignments = this.consistentAssignments();
    const moduloAssignments = this.modulo.assignAll(this.keyNames(), this.servers);
    const activeIds = this.activeServerIds();

    const consistentDistribution = computeLoadStats(consistentAssignments, activeIds);
    const moduloDistribution = computeLoadStats(moduloAssignments, activeIds);

    return {
      config: { ...this.config },
      servers: this.servers.map((server) => ({ ...server })),
      keys,
      ring: this.ring.snapshot(),
      overview: {
        physicalServers: this.servers.length,
        virtualNodes: this.ring.getVirtualNodes().length,
        totalKeys: this.keys.size,
        replicationFactor: this.config.replicationFactor,
        activeServers: activeIds.length,
        keysRedistributed: this.lastRedistribution?.consistent.keysMoved ?? 0,
      },
      distribution: {
        consistent: consistentDistribution,
        modulo: moduloDistribution,
      },
      comparison: {
        consistent: {
          assignments: consistentAssignments,
          distribution: consistentDistribution,
          lastRedistribution: this.lastRedistribution?.consistent ?? null,
        },
        modulo: {
          assignments: moduloAssignments,
          distribution: moduloDistribution,
          lastRedistribution: this.lastRedistribution?.modulo ?? null,
        },
      },
      replication: this.buildReplicationView(keys),
      events: [...this.events],
      lastRedistribution: this.lastRedistribution,
      durabilityDisclaimer: DURABILITY_DISCLAIMER,
    };
  }

  listServers(): PhysicalServer[] {
    return this.servers.map((server) => ({ ...server }));
  }

  listKeys(): KeyPlacement[] {
    return this.listKeyPlacements();
  }

  getPlacement(key: string): KeyPlacement {
    if (!this.keys.has(key)) {
      throw new ClusterError(404, "KEY_NOT_FOUND", `Key '${key}' was not found`);
    }
    return this.placementFor(key);
  }

  getRing() {
    return this.ring.snapshot();
  }

  getEvents(): ClusterEvent[] {
    return [...this.events];
  }

  addServer(input: { id?: string; name?: string; capacity?: number }): PhysicalServer {
    const id = (input.id?.trim() || this.nextServerId()).trim();
    this.assertServerId(id);
    if (this.servers.some((server) => server.id === id)) {
      throw new ClusterError(409, "SERVER_EXISTS", `Server '${id}' already exists`);
    }
    const capacity = this.normalizeCapacity(input.capacity ?? 1);
    const server: PhysicalServer = {
      id,
      name: input.name?.trim() || id,
      capacity,
      status: "active",
    };

    this.withTopologyChange(`Added server ${id}`, () => {
      this.servers.push(server);
    });
    this.pushEvent("server_added", `Server ${id} added with capacity ${capacity}`, {
      serverId: id,
      capacity,
    });
    this.emit();
    return { ...server };
  }

  removeServer(serverId: string): void {
    const server = this.requireServer(serverId);
    this.withTopologyChange(`Removed server ${serverId}`, () => {
      this.servers = this.servers.filter((item) => item.id !== serverId);
    });
    this.pushEvent("server_removed", `Server ${server.id} removed from the cluster`, {
      serverId,
    });
    this.emit();
  }

  crashServer(serverId: string): PhysicalServer {
    const server = this.requireServer(serverId);
    if (server.status === "crashed") {
      throw new ClusterError(409, "SERVER_ALREADY_CRASHED", `Server '${serverId}' is already crashed`);
    }
    this.withTopologyChange(`Crashed server ${serverId}`, () => {
      server.status = "crashed";
    });
    this.pushEvent(
      "server_crashed",
      `Server ${serverId} crashed and was removed from the active ring. Ownership changes do not recover stored data.`,
      { serverId },
    );
    this.emit();
    return { ...server };
  }

  recoverServer(serverId: string): PhysicalServer {
    const server = this.requireServer(serverId);
    if (server.status === "active") {
      throw new ClusterError(409, "SERVER_ALREADY_ACTIVE", `Server '${serverId}' is already active`);
    }
    this.withTopologyChange(`Recovered server ${serverId}`, () => {
      server.status = "active";
    });
    this.pushEvent(
      "server_recovered",
      `Server ${serverId} recovered and rejoined the ring. Rejoining does not restore previously lost data.`,
      { serverId },
    );
    this.emit();
    return { ...server };
  }

  changeCapacity(serverId: string, capacity: number): PhysicalServer {
    const server = this.requireServer(serverId);
    const next = this.normalizeCapacity(capacity);
    if (server.capacity === next) {
      return { ...server };
    }
    const previous = server.capacity;
    this.withTopologyChange(`Changed capacity of ${serverId}`, () => {
      server.capacity = next;
    });
    this.pushEvent(
      "server_capacity_changed",
      `Server ${serverId} capacity changed from ${previous} to ${next}`,
      { serverId, previous, capacity: next },
    );
    this.emit();
    return { ...server };
  }

  createKey(key: string): KeyPlacement {
    const normalized = key.trim();
    this.assertKey(normalized);
    if (this.keys.has(normalized)) {
      throw new ClusterError(409, "KEY_EXISTS", `Key '${normalized}' already exists`);
    }
    this.keys.set(normalized, { key: normalized, createdAt: new Date().toISOString() });
    this.previousOwners.set(normalized, null);
    const placement = this.placementFor(normalized);
    this.pushEvent("key_created", `Key ${normalized} created and placed on ${placement.primaryOwner ?? "no server"}`, {
      key: normalized,
      hash: placement.hash,
      primaryOwner: placement.primaryOwner,
      replicaOwners: placement.replicaOwners,
    });
    this.emit();
    return placement;
  }

  createKeysBulk(input: { prefix?: string; count: number; start?: number }): KeyPlacement[] {
    const prefix = (input.prefix ?? "user_").trim() || "user_";
    const count = input.count;
    const start = input.start ?? 1;
    if (!Number.isInteger(count) || count < 1 || count > 1000) {
      throw new ClusterError(400, "INVALID_BULK_COUNT", "Bulk count must be an integer between 1 and 1000");
    }
    const created: KeyPlacement[] = [];
    for (let i = 0; i < count; i += 1) {
      const key = `${prefix}${start + i}`;
      if (this.keys.has(key)) {
        continue;
      }
      this.assertKey(key);
      this.keys.set(key, { key, createdAt: new Date().toISOString() });
      this.previousOwners.set(key, null);
      created.push(this.placementFor(key));
    }
    this.pushEvent("key_created", `Bulk generated ${created.length} keys with prefix '${prefix}'`, {
      prefix,
      requested: count,
      created: created.length,
    });
    this.emit();
    return created;
  }

  deleteKey(key: string): void {
    if (!this.keys.has(key)) {
      throw new ClusterError(404, "KEY_NOT_FOUND", `Key '${key}' was not found`);
    }
    this.keys.delete(key);
    this.previousOwners.delete(key);
    this.pushEvent("key_deleted", `Key ${key} deleted`, { key });
    this.emit();
  }

  updateConfig(input: { virtualNodesPerServer?: number; replicationFactor?: number }): ClusterConfig {
    const nextVnodes =
      input.virtualNodesPerServer === undefined
        ? this.config.virtualNodesPerServer
        : this.normalizeVnodes(input.virtualNodesPerServer);
    const nextRf =
      input.replicationFactor === undefined
        ? this.config.replicationFactor
        : this.normalizeReplicationFactor(input.replicationFactor);

    const vnodesChanged = nextVnodes !== this.config.virtualNodesPerServer;
    const rfChanged = nextRf !== this.config.replicationFactor;
    if (!vnodesChanged && !rfChanged) {
      return { ...this.config };
    }

    if (vnodesChanged) {
      this.withTopologyChange(`Virtual nodes per server set to ${nextVnodes}`, () => {
        this.config.virtualNodesPerServer = nextVnodes;
      });
    } else {
      this.config.replicationFactor = nextRf;
    }

    if (rfChanged) {
      this.config.replicationFactor = nextRf;
      this.pushEvent(
        "replication_changed",
        `Replication factor set to ${nextRf}. Replica lists are placement simulations, not durable copies.`,
        { replicationFactor: nextRf },
      );
    }

    this.pushEvent("config_changed", "Cluster configuration updated", {
      virtualNodesPerServer: this.config.virtualNodesPerServer,
      replicationFactor: this.config.replicationFactor,
    });
    this.emit();
    return { ...this.config };
  }

  runAddServerExperiment(serverId?: string): ExperimentResult {
    const id = serverId?.trim() || this.nextServerId("experiment");
    const beforeKeys = this.keyNames();
    const beforeServers = this.servers.map((server) => ({ ...server }));
    const beforeConsistent = this.consistentAssignments();
    const beforeModulo = this.modulo.assignAll(beforeKeys, beforeServers);
    const beforeActive = this.activeServerIds();

    this.addServer({ id, name: id, capacity: 1 });

    const afterConsistent = this.consistentAssignments();
    const afterModulo = this.modulo.assignAll(this.keyNames(), this.servers);
    const afterActive = this.activeServerIds();

    const consistent = computeRedistribution(
      beforeConsistent,
      afterConsistent,
      beforeActive,
      afterActive,
    );
    const modulo = computeRedistribution(beforeModulo, afterModulo, beforeActive, afterActive);

    this.lastRedistribution = {
      trigger: `Experiment: added server ${id}`,
      consistent,
      modulo,
    };
    this.pushEvent(
      "experiment_run",
      `Add-server experiment: consistent hashing moved ${consistent.keysMoved} keys; modulo hashing moved ${modulo.keysMoved} keys`,
      {
        addedServerId: id,
        consistentMoved: consistent.keysMoved,
        moduloMoved: modulo.keysMoved,
      },
    );
    this.emit();

    return {
      addedServerId: id,
      keyCount: beforeKeys.length,
      consistent,
      modulo,
      snapshot: this.getSnapshot(),
    };
  }

  reset(reason = "Cluster reset to the default topology"): ClusterSnapshot {
    this.servers = [
      { id: "alpha", name: "Alpha", capacity: 1, status: "active" },
      { id: "beta", name: "Beta", capacity: 1, status: "active" },
      { id: "gamma", name: "Gamma", capacity: 2, status: "active" },
    ];
    this.config = { virtualNodesPerServer: 10, replicationFactor: 2 };
    this.keys.clear();
    this.previousOwners.clear();
    this.lastRedistribution = null;
    this.events = [];
    this.eventSeq = 0;

    const seedKeys = [
      "user_101",
      "user_102",
      "product_101",
      "order_101",
      ...Array.from({ length: 36 }, (_, i) => `user_${103 + i}`),
      ...Array.from({ length: 12 }, (_, i) => `product_${102 + i}`),
      ...Array.from({ length: 12 }, (_, i) => `order_${102 + i}`),
    ];
    for (const key of seedKeys) {
      this.keys.set(key, { key, createdAt: new Date().toISOString() });
      this.previousOwners.set(key, null);
    }

    this.rebuildRing();
    this.pushEvent("cluster_reset", reason, {
      servers: this.servers.map((server) => server.id),
      keys: this.keys.size,
    });
    this.emit();
    return this.getSnapshot();
  }

  private withTopologyChange(trigger: string, mutate: () => void): void {
    const beforeKeys = this.keyNames();
    const beforeServers = this.servers.map((server) => ({ ...server }));
    const beforeConsistent = this.consistentAssignments();
    const beforeModulo = this.modulo.assignAll(beforeKeys, beforeServers);
    const beforeActive = this.activeServerIds();

    mutate();
    this.rebuildRing();

    const afterConsistent = this.consistentAssignments();
    const afterModulo = this.modulo.assignAll(this.keyNames(), this.servers);
    const afterActive = this.activeServerIds();

    for (const key of this.keyNames()) {
      const previous = beforeConsistent[key] ?? null;
      const next = afterConsistent[key] ?? null;
      if (previous !== next) {
        this.previousOwners.set(key, previous);
        this.pushEvent("key_reassigned", `Key ${key} moved from ${previous ?? "none"} to ${next ?? "none"}`, {
          key,
          previousOwner: previous,
          primaryOwner: next,
        });
      }
    }

    const consistent = computeRedistribution(
      beforeConsistent,
      afterConsistent,
      beforeActive,
      afterActive,
    );
    const modulo = computeRedistribution(beforeModulo, afterModulo, beforeActive, afterActive);
    this.lastRedistribution = { trigger, consistent, modulo };
  }

  private rebuildRing(): void {
    this.ring.rebuild(this.servers, this.config.virtualNodesPerServer);
  }

  private listKeyPlacements(): KeyPlacement[] {
    return this.keyNames()
      .sort((a, b) => a.localeCompare(b))
      .map((key) => this.placementFor(key));
  }

  private placementFor(key: string): KeyPlacement {
    const replicas = this.ring.findReplicaOwners(key, this.config.replicationFactor);
    return {
      key,
      hash: replicas.hash,
      primaryOwner: replicas.primaryOwner,
      replicaOwners: replicas.replicaOwners,
      previousOwner: this.previousOwners.get(key) ?? null,
      vnodeId: replicas.vnodeId,
    };
  }

  private consistentAssignments(): Record<string, string | null> {
    const result: Record<string, string | null> = {};
    for (const key of this.keyNames()) {
      result[key] = this.ring.findReplicaOwners(key, 1).primaryOwner;
    }
    return result;
  }

  private buildReplicationView(keys: KeyPlacement[]): ReplicationView {
    const failureImpact = this.servers
      .slice()
      .sort((a, b) => a.id.localeCompare(b.id))
      .map((server) => ({
        serverId: server.id,
        status: server.status,
        keysAsPrimary: keys.filter((item) => item.primaryOwner === server.id).length,
        keysAsReplica: keys.filter((item) => item.replicaOwners.includes(server.id)).length,
      }));

    return {
      replicationFactor: this.config.replicationFactor,
      note: DURABILITY_DISCLAIMER,
      placements: keys.map((item) => ({
        key: item.key,
        hash: item.hash,
        primaryOwner: item.primaryOwner,
        replicaOwners: item.replicaOwners,
        requestedReplicas: this.config.replicationFactor,
        assignedReplicas: item.replicaOwners.length,
        underReplicated: item.replicaOwners.length < this.config.replicationFactor,
      })),
      failureImpact,
    };
  }

  private keyNames(): string[] {
    return [...this.keys.keys()];
  }

  private activeServerIds(): string[] {
    return this.servers
      .filter((server) => server.status === "active")
      .map((server) => server.id)
      .sort((a, b) => a.localeCompare(b));
  }

  private requireServer(serverId: string): PhysicalServer {
    const server = this.servers.find((item) => item.id === serverId);
    if (!server) {
      throw new ClusterError(404, "SERVER_NOT_FOUND", `Server '${serverId}' was not found`);
    }
    return server;
  }

  private nextServerId(prefix = "server"): string {
    let n = 1;
    while (this.servers.some((server) => server.id === `${prefix}-${n}`)) {
      n += 1;
    }
    return `${prefix}-${n}`;
  }

  private assertServerId(id: string): void {
    if (!SERVER_ID_PATTERN.test(id)) {
      throw new ClusterError(
        400,
        "INVALID_SERVER_ID",
        "Server id must start with an alphanumeric character and contain only letters, numbers, '_' or '-'",
      );
    }
  }

  private assertKey(key: string): void {
    if (!KEY_PATTERN.test(key)) {
      throw new ClusterError(
        400,
        "INVALID_KEY",
        "Key must be 1-128 characters and contain only letters, numbers, '_', '.', ':', or '-'",
      );
    }
  }

  private normalizeCapacity(capacity: number): number {
    if (!Number.isFinite(capacity) || capacity <= 0 || capacity > 16) {
      throw new ClusterError(400, "INVALID_CAPACITY", "Capacity must be a number greater than 0 and at most 16");
    }
    return Math.round(capacity * 100) / 100;
  }

  private normalizeVnodes(value: number): number {
    if (!Number.isInteger(value) || value < 1 || value > 200) {
      throw new ClusterError(400, "INVALID_VNODES", "Virtual nodes per server must be an integer between 1 and 200");
    }
    return value;
  }

  private normalizeReplicationFactor(value: number): number {
    if (![1, 2, 3].includes(value)) {
      throw new ClusterError(400, "INVALID_REPLICATION_FACTOR", "Replication factor must be 1, 2, or 3");
    }
    return value;
  }

  private pushEvent(type: ClusterEventType, message: string, details?: Record<string, unknown>): void {
    this.eventSeq += 1;
    const event: ClusterEvent = {
      id: `evt-${this.eventSeq}`,
      timestamp: new Date().toISOString(),
      type,
      message,
      details,
    };
    this.events.unshift(event);
    if (this.events.length > MAX_EVENTS) {
      this.events.length = MAX_EVENTS;
    }
  }

  private emit(): void {
    const snapshot = this.getSnapshot();
    for (const listener of this.listeners) {
      listener(snapshot);
    }
  }
}
