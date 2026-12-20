import { prisma } from "../../shared/db.ts";
import type { AdjustmentEntity } from "../models/adjustments.ts";
import { fromDate, type InsertResult, insertIdempotent, omitNulls, toDate, toNumber } from "./common.ts";

type AdjustmentRow = Awaited<ReturnType<typeof prisma.adjustment.findFirstOrThrow>>;

/** Database row -> API shape. contestedBy only exists on CONTESTATION (a CHECK in the migration guarantees it). */
const toAdjustment = (row: AdjustmentRow) =>
    omitNulls({
        type: row.type,
        adjustmentId: row.adjustmentId,
        saleId: row.saleId,
        adjustmentDate: fromDate(row.adjustmentDate),
        amountCents: toNumber(row.amountCents),
        contestedBy: row.contestedBy,
    }) as AdjustmentEntity;

export const insertAdjustments = (
    tenantId: string,
    rows: (AdjustmentEntity & { hash: string })[],
): Promise<InsertResult> =>
    insertIdempotent(
        rows.map((row) => row.adjustmentId),
        async () => {
            const created = await prisma.adjustment.createManyAndReturn({
                data: rows.map(({ hash, description: _description, ...item }) => ({
                    ...item,
                    tenantId,
                    payloadHash: hash,
                    adjustmentDate: toDate(item.adjustmentDate),
                    amountCents: BigInt(item.amountCents),
                })),
                skipDuplicates: true,
                select: { adjustmentId: true },
            });
            return created.map((row) => row.adjustmentId);
        },
        async (adjustmentIds) =>
            (
                await prisma.adjustment.findMany({
                    where: { tenantId, adjustmentId: { in: adjustmentIds } },
                    select: { adjustmentId: true, payloadHash: true },
                })
            ).map((row) => ({ id: row.adjustmentId, hash: row.payloadHash })),
    );

export const adjustmentsOfSale = async (tenantId: string, saleId: string) =>
    (await prisma.adjustment.findMany({ where: { tenantId, saleId }, orderBy: { createdAt: "asc" } })).map(
        toAdjustment,
    );
