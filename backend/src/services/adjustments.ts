import { env } from "../config/env.ts";
import type { AdjustmentEntity } from "../data/models/adjustments.ts";
import type { BatchResult } from "../data/models/common.ts";
import type { SaleEntity } from "../data/models/sales.ts";
import { insertAdjustments } from "../data/repositories/adjustments.ts";
import { findSales } from "../data/repositories/sales.ts";
import { type FieldError, HttpError } from "../shared/exceptions.ts";
import { registerBatch } from "./common.ts";
import { invalidateSales } from "./sales.ts";

/**
 * REFUND eligibility: the sale passed antifraud and, for cards, was 3DS-authenticated.
 * Returns the rejection reason, or null if the refund is allowed.
 * ponytail: PIX has no 3DS, so only the score applies. Evolution: a dedicated rule for PIX returns (MED).
 */
export function refundRejectionReason(sale: SaleEntity | undefined, maxScore: number): string | null {
    if (!sale) return "sale not found in this tenant (send the sale before the REFUND)";
    if (sale.antifraudScore > maxScore)
        return `sale rejected by antifraud (score ${sale.antifraudScore} > ${maxScore})`;
    if (sale.paymentMethod !== "PIX" && !sale.threeDsAuthenticated) return "sale without 3DS authentication";
    return null;
}

/** An ineligible REFUND = 422 for the whole batch (nothing is stored), with the index of each rejected item. */
async function validateRefunds(tenantId: string, items: AdjustmentEntity[]) {
    const refunds = items.flatMap((item, i) => (item.type === "REFUND" ? [{ item, i }] : []));
    if (!refunds.length) return;
    const sales = await findSales(tenantId, [...new Set(refunds.map(({ item }) => item.saleId))]);
    const byId = new Map(sales.map((sale) => [sale.saleId, sale]));
    const errors: FieldError[] = refunds.flatMap(({ item, i }) => {
        const reason = refundRejectionReason(byId.get(item.saleId), env.refundMaxAntifraudScore);
        return reason ? [{ field: `${i}.saleId`, message: reason }] : [];
    });
    if (errors.length) throw new HttpError(422, "One or more REFUNDs are not eligible; nothing was stored.", errors);
}

export async function registerAdjustments(tenantId: string, items: AdjustmentEntity[]): Promise<BatchResult> {
    await validateRefunds(tenantId, items);
    const result = await registerBatch(items, "adjustmentId", (rows) => insertAdjustments(tenantId, rows));
    const created = new Set(result.inserted);
    await invalidateSales(
        tenantId,
        items.filter((item) => created.has(item.adjustmentId)).map((item) => item.saleId),
    );
    return result;
}
