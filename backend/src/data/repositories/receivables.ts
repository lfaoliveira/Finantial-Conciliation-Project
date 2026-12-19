import { prisma } from "../../shared/db.ts";
import type { ReceivableEntity } from "../models/receivables.ts";
import { fromDate, type InsertResult, insertIdempotent, omitNulls, toDate, toNumber } from "./common.ts";

type ReceivableRow = Awaited<ReturnType<typeof prisma.receivable.findFirstOrThrow>>;

/** Database row -> API shape (same field order as the contract). */
const toReceivable = (row: ReceivableRow): ReceivableEntity =>
    omitNulls({
        receivableId: row.receivableId,
        saleId: row.saleId,
        installmentNumber: row.installmentNumber,
        expectedDate: fromDate(row.expectedDate),
        paidDate: row.paidDate && fromDate(row.paidDate),
        grossAmountCents: toNumber(row.grossAmountCents),
        feeAmountCents: toNumber(row.feeAmountCents),
        netAmountCents: toNumber(row.netAmountCents),
        bankCode: row.bankCode,
    });

export const insertReceivables = (
    tenantId: string,
    rows: (ReceivableEntity & { hash: string })[],
): Promise<InsertResult> =>
    insertIdempotent(
        rows.map((row) => row.receivableId),
        async () => {
            const created = await prisma.receivable.createManyAndReturn({
                data: rows.map(({ hash, ...item }) => ({
                    ...item,
                    tenantId,
                    payloadHash: hash,
                    expectedDate: toDate(item.expectedDate),
                    paidDate: item.paidDate && toDate(item.paidDate),
                    grossAmountCents: BigInt(item.grossAmountCents),
                    feeAmountCents: BigInt(item.feeAmountCents),
                    netAmountCents: BigInt(item.netAmountCents),
                })),
                skipDuplicates: true,
                select: { receivableId: true },
            });
            return created.map((row) => row.receivableId);
        },
        async (receivableIds) =>
            (
                await prisma.receivable.findMany({
                    where: { tenantId, receivableId: { in: receivableIds } },
                    select: { receivableId: true, payloadHash: true },
                })
            ).map((row) => ({ id: row.receivableId, hash: row.payloadHash })),
    );

export const receivablesOfSale = async (tenantId: string, saleId: string) =>
    (await prisma.receivable.findMany({ where: { tenantId, saleId }, orderBy: { createdAt: "asc" } })).map(
        toReceivable,
    );
