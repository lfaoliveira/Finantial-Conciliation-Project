import { createHash } from "node:crypto";
import type { BatchResult } from "../data/models/common.ts";
import type { InsertResult } from "../data/repositories/common.ts";

/** Zod returns keys in schema order, so the JSON of a validated item is canonical. */
export const hashPayload = (item: object) => createHash("sha256").update(JSON.stringify(item)).digest("hex");

/**
 * Batch idempotency rule: new id = inserted; same id and same content = duplicates (safe resend);
 * same id with different content = conflicts (the first version is kept and the client is told).
 */
export async function registerBatch<T extends object>(
    items: T[],
    key: keyof T & string,
    insert: (rows: (T & { hash: string })[]) => Promise<InsertResult>,
): Promise<BatchResult> {
    const rows = items.map((item) => ({ ...item, hash: hashPayload(item) }));
    const { inserted, hashes } = await insert(rows);
    const result: BatchResult = { received: items.length, inserted: [], duplicates: [], conflicts: [] };
    rows.forEach((row, i) => {
        const id = String(row[key]);
        if (inserted[i]) result.inserted.push(id);
        else (hashes.get(id) === row.hash ? result.duplicates : result.conflicts).push(id);
    });
    return result;
}
