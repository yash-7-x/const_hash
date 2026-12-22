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

export interface RingSnapshot {
  size: number;
  virtualNodes: VirtualNode[];
  activeServerIds: string[];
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
