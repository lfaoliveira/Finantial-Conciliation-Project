import type { ContestedBy } from "../../generated/prisma/enums.ts";

type AdjustmentFields = {
    adjustmentId: string;
    saleId: string;
    /** YYYY-MM-DD */
    adjustmentDate: string;
    amountCents: number;
};

/**
 * Prisma model `Adjustment` (table `adjustments`), without tenantId, payloadHash and createdAt.
 * contestedBy exists only on CONTESTATION (a CHECK in the migration guarantees it).
 */
export type AdjustmentEntity =
    | ({ type: "REFUND" | "CANCELLATION" } & AdjustmentFields)
    | ({ type: "CONTESTATION"; contestedBy: ContestedBy } & AdjustmentFields);
