import { prisma } from "../../shared/db.ts";
import type { SaleDetailEntity, SaleEntity } from "../models/sales.ts";
import { adjustmentsOfSale } from "./adjustments.ts";
import { type InsertResult, insertIdempotent, omitNulls, toNumber } from "./common.ts";
import { receivablesOfSale } from "./receivables.ts";

type SaleRow = Awaited<ReturnType<typeof prisma.sale.findFirstOrThrow>>;

/** Database row -> API shape (same field order as the contract). */
const toSale = (row: SaleRow): SaleEntity =>
    omitNulls({
        saleId: row.saleId,
        merchantCnpj: row.merchantCnpj,
        saleDate: row.saleDate.toISOString(),
        paymentMethod: row.paymentMethod,
        cardBrand: row.cardBrand,
        installments: row.installments,
        grossAmountCents: toNumber(row.grossAmountCents),
        mdrBps: row.mdrBps,
        antifraudScore: row.antifraudScore,
        threeDsAuthenticated: row.threeDsAuthenticated,
        bankCode: row.bankCode,
    });

export const insertSales = (tenantId: string, rows: (SaleEntity & { hash: string })[]): Promise<InsertResult> =>
    insertIdempotent(
        rows.map((row) => row.saleId),
        async () => {
            const created = await prisma.sale.createManyAndReturn({
                data: rows.map(({ hash, ...sale }) => ({
                    ...sale,
                    tenantId,
                    payloadHash: hash,
                    saleDate: new Date(sale.saleDate),
                    grossAmountCents: BigInt(sale.grossAmountCents),
                })),
                skipDuplicates: true,
                select: { saleId: true },
            });
            return created.map((row) => row.saleId);
        },
        async (saleIds) =>
            (
                await prisma.sale.findMany({
                    where: { tenantId, saleId: { in: saleIds } },
                    select: { saleId: true, payloadHash: true },
                })
            ).map((row) => ({ id: row.saleId, hash: row.payloadHash })),
    );

/** Tenant sales by id (missing ones are simply not returned). */
export const findSales = async (tenantId: string, saleIds: string[]) =>
    (await prisma.sale.findMany({ where: { tenantId, saleId: { in: saleIds } } })).map(toSale);

/** Sale with receivables and adjustments; null if it does not exist (the controller answers 404). */
export async function findSaleDetail(tenantId: string, saleId: string): Promise<SaleDetailEntity | null> {
    const [[sale], receivables, adjustments] = await Promise.all([
        findSales(tenantId, [saleId]),
        receivablesOfSale(tenantId, saleId),
        adjustmentsOfSale(tenantId, saleId),
    ]);
    return sale ? { ...sale, receivables, adjustments } : null;
}
