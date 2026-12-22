const PALETTE = [
  "#f472b6",
  "#c084fc",
  "#fb7185",
  "#818cf8",
  "#e879f9",
  "#f9a8d4",
  "#a78bfa",
  "#f0abfc",
  "#fda4af",
  "#93c5fd",
];

export function colorForServer(serverId: string, serverIds: string[]): string {
  const index = Math.max(0, serverIds.indexOf(serverId));
  return PALETTE[index % PALETTE.length] ?? "#f472b6";
}

export function formatHash(hash: number): string {
  return hash.toString(16).padStart(8, "0");
}

export function formatNumber(value: number, digits = 2): string {
  return value.toLocaleString(undefined, {
    maximumFractionDigits: digits,
    minimumFractionDigits: 0,
  });
}
