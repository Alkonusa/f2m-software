import { db } from "../db";

type Id = string | number;
type Delegate = { findMany: (args: { where: { id: { in: Id[] } } }) => Promise<Array<{ id: Id }>> };

/**
 * Load many rows of a model by IDs and return a Map for O(1) look-ups.
 *
 * @param modelName Prisma model name camelCase (e.g. "project", "poPaymentTerm")
 * @param ids Array of IDs to fetch
 */
export async function loadManyByIds<T extends { id: Id }>(
  modelName: string,
  ids: Id[],
): Promise<Map<Id, T>> {
  if (!ids.length) return new Map();

  const uniqueIds = Array.from(new Set(ids));
  const delegate = (db as unknown as Record<string, Delegate>)[modelName];
  if (!delegate || typeof delegate.findMany !== "function") {
    throw new Error(`Invalid Prisma model delegate: ${modelName}`);
  }

  const rows = (await delegate.findMany({ where: { id: { in: uniqueIds } } })) as T[];
  const map = new Map<Id, T>();
  for (const row of rows) map.set(row.id, row);
  return map;
}

