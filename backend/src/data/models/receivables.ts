/** Prisma model `Receivable` (table `receivables`), without tenantId, payloadHash and createdAt. */
export type ReceivableEntity = {
    receivableId: string;
    saleId: string;
    installmentNumber: number;
    /** YYYY-MM-DD */
    expectedDate: string;
    /** YYYY-MM-DD; absent = not paid yet */
    paidDate?: string;
    grossAmountCents: number;
    feeAmountCents: number;
    netAmountCents: number;
    bankCode: string;
};
