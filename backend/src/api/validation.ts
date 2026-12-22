import { z } from "zod";

export const addServerSchema = z.object({
  id: z.string().trim().min(1).max(64).optional(),
  name: z.string().trim().min(1).max(64).optional(),
  capacity: z.number().positive().max(16).optional(),
});

export const capacitySchema = z.object({
  capacity: z.number().positive().max(16),
});

export const createKeySchema = z.object({
  key: z.string().trim().min(1).max(128).optional(),
  prefix: z.string().trim().min(1).max(64).optional(),
  count: z.number().int().min(1).max(1000).optional(),
  start: z.number().int().min(0).max(1_000_000).optional(),
});

export const configSchema = z
  .object({
    virtualNodesPerServer: z.number().int().min(1).max(200).optional(),
    replicationFactor: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional(),
  })
  .refine(
    (value) => value.virtualNodesPerServer !== undefined || value.replicationFactor !== undefined,
    { message: "Provide virtualNodesPerServer and/or replicationFactor" },
  );

export const experimentSchema = z.object({
  serverId: z.string().trim().min(1).max(64).optional(),
});

export function parseBody<T>(schema: z.ZodType<T>, body: unknown): T {
  const result = schema.safeParse(body ?? {});
  if (!result.success) {
    const message = result.error.issues.map((issue) => issue.message).join("; ");
    const error = new Error(message) as Error & { status: number; code: string };
    error.status = 400;
    error.code = "VALIDATION_ERROR";
    throw error;
  }
  return result.data;
}
