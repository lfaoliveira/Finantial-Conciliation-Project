import type { BatchResult } from "../data/models/common.ts";
import type { ReceivableEntity } from "../data/models/receivables.ts";
import { insertReceivables } from "../data/repositories/receivables.ts";
import { registerBatch } from "./common.ts";
import { invalidateSales } from "./sales.ts";

export async function registerReceivables(tenantId: string, items: ReceivableEntity[]): Promise<BatchResult> {
    const result = await registerBatch(items, "receivableId", (rows) => insertReceivables(tenantId, rows));
    const created = new Set(result.inserted);
    await invalidateSales(
        tenantId,
        items.filter((item) => created.has(item.receivableId)).map((item) => item.saleId),
    );
    return result;
}
