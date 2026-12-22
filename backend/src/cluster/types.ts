import type {
  KeyPlacement,
  LoadStats,
  PhysicalServer,
  RedistributionStats,
  RingSnapshot,
  VirtualNode,
} from "../hashing/types.js";

export type ClusterEventType =
  | "server_added"
  | "server_removed"
  | "server_crashed"
  | "server_recovered"
  | "server_capacity_changed"
  | "key_created"
  | "key_deleted"
  | "key_reassigned"
  | "replication_changed"
  | "config_changed"
  | "experiment_run"
  | "cluster_reset";

export interface ClusterEvent {
  id: string;
  timestamp: string;
  type: ClusterEventType;
  message: string;
  details?: Record<string, unknown>;
}

export interface ClusterConfig {
  virtualNodesPerServer: number;
  replicationFactor: number;
}

export interface StoredKey {
  key: string;
  createdAt: string;
}

export interface OverviewStats {
  physicalServers: number;
  virtualNodes: number;
  totalKeys: number;
  replicationFactor: number;
  activeServers: number;
  keysRedistributed: number;
}

export interface AlgorithmComparison {
  consistent: {
    assignments: Record<string, string | null>;
    distribution: LoadStats;
    lastRedistribution: RedistributionStats | null;
  };
  modulo: {
    assignments: Record<string, string | null>;
    distribution: LoadStats;
    lastRedistribution: RedistributionStats | null;
  };
}

export interface ReplicationView {
  replicationFactor: number;
  note: string;
  placements: Array<{
    key: string;
    hash: number;
    primaryOwner: string | null;
    replicaOwners: string[];
    requestedReplicas: number;
    assignedReplicas: number;
    underReplicated: boolean;
  }>;
  failureImpact: Array<{
    serverId: string;
    status: PhysicalServer["status"];
    keysAsPrimary: number;
    keysAsReplica: number;
  }>;
}

export interface ClusterSnapshot {
  config: ClusterConfig;
  servers: PhysicalServer[];
  keys: KeyPlacement[];
  ring: RingSnapshot;
  overview: OverviewStats;
  distribution: {
    consistent: LoadStats;
    modulo: LoadStats;
  };
  comparison: AlgorithmComparison;
  replication: ReplicationView;
  events: ClusterEvent[];
  lastRedistribution: {
    trigger: string;
    consistent: RedistributionStats;
    modulo: RedistributionStats;
  } | null;
  durabilityDisclaimer: string;
}

export interface ExperimentResult {
  addedServerId: string;
  keyCount: number;
  consistent: RedistributionStats;
  modulo: RedistributionStats;
  snapshot: ClusterSnapshot;
}

export type { KeyPlacement, LoadStats, PhysicalServer, RedistributionStats, VirtualNode };
