import type { CardBrand, PaymentMethod } from "../../generated/prisma/enums.ts";
import type { AdjustmentEntity } from "./adjustments.ts";
import type { ReceivableEntity } from "./receivables.ts";

/** Prisma model `Sale` (table `sales`), without tenantId, payloadHash and createdAt. */
export type SaleEntity = {
    saleId: string;
    merchantCnpj: string;
    /** ISO 8601 in UTC */
    saleDate: string;
    paymentMethod: PaymentMethod;
    cardBrand?: CardBrand;
    installments: number;
    grossAmountCents: number;
    mdrBps: number;
    antifraudScore: number;
    threeDsAuthenticated?: boolean;
    bankCode: string;
};

export type SaleDetailEntity = SaleEntity & { receivables: ReceivableEntity[]; adjustments: AdjustmentEntity[] };
