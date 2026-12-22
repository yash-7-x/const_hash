import type { LoadStats, RedistributionStats } from "../hashing/types.js";

export function computeLoadStats(
  assignments: Record<string, string | null>,
  serverIds: string[],
): LoadStats {
  const perServer: Record<string, number> = {};
  for (const id of serverIds) {
    perServer[id] = 0;
  }

  let totalKeys = 0;
  for (const owner of Object.values(assignments)) {
    totalKeys += 1;
    if (owner && perServer[owner] !== undefined) {
      perServer[owner] += 1;
    }
  }

  const loads = serverIds.map((id) => perServer[id] ?? 0);
  const maxLoad = loads.length === 0 ? 0 : Math.max(...loads);
  const minLoad = loads.length === 0 ? 0 : Math.min(...loads);
  const meanLoad = loads.length === 0 ? 0 : loads.reduce((sum, value) => sum + value, 0) / loads.length;
  const variance =
    loads.length === 0
      ? 0
      : loads.reduce((sum, value) => sum + (value - meanLoad) ** 2, 0) / loads.length;
  const stdDev = Math.sqrt(variance);

  const loadPercent: Record<string, number> = {};
  for (const id of serverIds) {
    loadPercent[id] = totalKeys === 0 ? 0 : ((perServer[id] ?? 0) / totalKeys) * 100;
  }

  const maxServerId =
    serverIds.find((id) => (perServer[id] ?? 0) === maxLoad) ?? null;
  const minServerId =
    serverIds.find((id) => (perServer[id] ?? 0) === minLoad) ?? null;

  return {
    totalKeys,
    perServer,
    loadPercent,
    maxLoad,
    minLoad,
    meanLoad,
    stdDev,
    maxServerId,
    minServerId,
  };
}

export function computeRedistribution(
  before: Record<string, string | null>,
  after: Record<string, string | null>,
  beforeServerIds: string[],
  afterServerIds: string[],
): RedistributionStats {
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  let keysMoved = 0;
  let keysUnchanged = 0;

  for (const key of keys) {
    const previous = before[key] ?? null;
    const next = after[key] ?? null;
    if (previous === next) {
      keysUnchanged += 1;
    } else {
      keysMoved += 1;
    }
  }

  const totalKeys = keys.size;
  return {
    totalKeys,
    keysMoved,
    keysUnchanged,
    percentMoved: totalKeys === 0 ? 0 : (keysMoved / totalKeys) * 100,
    before: computeLoadStats(before, beforeServerIds),
    after: computeLoadStats(after, afterServerIds),
  };
}

export function assignmentsFromOwners(
  keys: string[],
  ownerOf: (key: string) => string | null,
): Record<string, string | null> {
  const result: Record<string, string | null> = {};
  for (const key of keys) {
    result[key] = ownerOf(key);
  }
  return result;
}
