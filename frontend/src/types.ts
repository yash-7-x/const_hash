export type ServerStatus = "active" | "crashed";

export interface PhysicalServer {
  id: string;
  name: string;
  capacity: number;
  status: ServerStatus;
}

export interface VirtualNode {
  id: string;
  serverId: string;
  index: number;
  hash: number;
  collisionSalt: number;
}

export interface KeyPlacement {
  key: string;
  hash: number;
  primaryOwner: string | null;
  replicaOwners: string[];
  previousOwner: string | null;
  vnodeId: string | null;
}

export interface LoadStats {
  totalKeys: number;
  perServer: Record<string, number>;
  loadPercent: Record<string, number>;
  maxLoad: number;
  minLoad: number;
  meanLoad: number;
  stdDev: number;
  maxServerId: string | null;
  minServerId: string | null;
}

export interface RedistributionStats {
  totalKeys: number;
  keysMoved: number;
  keysUnchanged: number;
  percentMoved: number;
  before: LoadStats;
  after: LoadStats;
}

export interface ClusterEvent {
  id: string;
  timestamp: string;
  type: string;
  message: string;
  details?: Record<string, unknown>;
}

export interface ClusterSnapshot {
  config: {
    virtualNodesPerServer: number;
    replicationFactor: number;
  };
  servers: PhysicalServer[];
  keys: KeyPlacement[];
  ring: {
    size: number;
    virtualNodes: VirtualNode[];
    activeServerIds: string[];
  };
  overview: {
    physicalServers: number;
    virtualNodes: number;
    totalKeys: number;
    replicationFactor: number;
    activeServers: number;
    keysRedistributed: number;
  };
  distribution: {
    consistent: LoadStats;
    modulo: LoadStats;
  };
  comparison: {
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
  };
  replication: {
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
      status: ServerStatus;
      keysAsPrimary: number;
      keysAsReplica: number;
    }>;
  };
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
