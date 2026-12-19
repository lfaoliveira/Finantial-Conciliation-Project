import { prisma } from "../../shared/db.ts";

export type InsertResult = { inserted: boolean[]; hashes: Map<string, string> };
type StoredHash = { id: string; hash: string };

export const databaseAvailable = () =>
    prisma.$queryRaw`SELECT 1`.then(
        () => true,
        () => false,
    );

/** BigInt cents -> number: values up to 10^13 fit comfortably within 2^53. */
export const toNumber = (value: bigint) => Number(value);
/** "YYYY-MM-DD" <-> Date at UTC midnight (Postgres `date` columns). */
export const toDate = (value: string) => new Date(`${value}T00:00:00Z`);
export const fromDate = (value: Date) => value.toISOString().slice(0, 10);

/** Drops null fields: an optional field absent from the contract is stored as null. */
export const omitNulls = <T extends object>(row: T) =>
    Object.fromEntries(Object.entries(row).filter(([, value]) => value !== null)) as {
        [K in keyof T]: Exclude<T[K], null>;
    };

/**
 * Idempotent insert: `insert` runs createManyAndReturn with skipDuplicates (one INSERT ... ON CONFLICT DO NOTHING)
 * and returns the ids it stored; for the items that were not stored, `storedHashes` fetches the hash already in the
 * database (the service decides between duplicate and conflict). An id repeated inside the batch: the 1st
 * occurrence counts as inserted and the next ones are compared by hash, like a resend.
 */
export async function insertIdempotent(
    ids: string[],
    insert: () => Promise<string[]>,
    storedHashes: (ids: string[]) => Promise<StoredHash[]>,
): Promise<InsertResult> {
    const pending = new Set(await insert());
    const inserted = ids.map((id) => pending.delete(id));
    const existing = ids.filter((_, i) => !inserted[i]);
    const stored = existing.length ? await storedHashes([...new Set(existing)]) : [];
    return { inserted, hashes: new Map(stored.map(({ id, hash }) => [id, hash])) };
}
