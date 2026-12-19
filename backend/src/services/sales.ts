import type { BatchResult } from "../data/models/common.ts";
import type { SaleDetailEntity, SaleEntity } from "../data/models/sales.ts";
import { findSaleDetail, insertSales } from "../data/repositories/sales.ts";
import { cacheDel, cacheGet, cacheSet } from "../shared/cache.ts";
import { registerBatch } from "./common.ts";

export const saleCacheKey = (tenantId: string, saleId: string) => `sale:${tenantId}:${saleId}`;

export async function registerSales(tenantId: string, sales: SaleEntity[]): Promise<BatchResult> {
    // The same instant in different offsets must not become a "conflict": normalize to UTC before hashing.
    const normalized = sales.map((sale) => ({ ...sale, saleDate: new Date(sale.saleDate).toISOString() }));
    return registerBatch(normalized, "saleId", (rows) => insertSales(tenantId, rows));
}

/** Called after new children are COMMITted: the next read of the sale already sees them. */
export async function invalidateSales(tenantId: string, saleIds: string[]) {
    await cacheDel([...new Set(saleIds)].map((saleId) => saleCacheKey(tenantId, saleId)));
}

/**
 * Cache-aside with TTL (CACHE_TTL_SECONDS).
 * ponytail: a read that started before a child's COMMIT may write the stale version back after the
 * invalidation; the TTL bounds that delay. 404s are not cached. Evolution: version the key per sale.
 */
export async function getSaleDetail(
    tenantId: string,
    saleId: string,
): Promise<{ sale: SaleDetailEntity; cache: "HIT" | "MISS" } | null> {
    const key = saleCacheKey(tenantId, saleId);
    const cached = await cacheGet(key);
    if (cached) return { sale: JSON.parse(cached) as SaleDetailEntity, cache: "HIT" };
    const sale = await findSaleDetail(tenantId, saleId);
    if (!sale) return null;
    await cacheSet(key, JSON.stringify(sale));
    return { sale, cache: "MISS" };
}
