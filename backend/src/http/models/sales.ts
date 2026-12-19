import { z } from "zod";
import { adjustmentSchema } from "./adjustments.ts";
import { bankCode, batch, cents, id } from "./common.ts";
import { receivableSchema } from "./receivables.ts";

const saleFields = z.strictObject({
    saleId: id,
    merchantCnpj: z.string().regex(/^\d{14}$/, "14-digit CNPJ, unformatted"),
    saleDate: z.iso
        .datetime({ offset: true })
        .describe("ISO 8601 with offset (e.g. 2026-12-01T14:30:00-03:00); returned in UTC"),
    paymentMethod: z.enum(["DEBIT", "CREDIT", "PIX"]),
    cardBrand: z
        .enum(["VISA", "MASTERCARD", "ELO", "AMEX"])
        .optional()
        .describe("Required for DEBIT/CREDIT; absent for PIX"),
    installments: z.int().min(1).max(12).describe("DEBIT and PIX: always 1"),
    grossAmountCents: cents,
    mdrBps: z.int().min(0).max(2000).describe("Contracted MDR rate in basis points (299 = 2.99%)"),
    antifraudScore: z.int().min(0).max(100).describe("Antifraud score at authorization (0-100; higher = riskier)"),
    threeDsAuthenticated: z
        .boolean()
        .optional()
        .describe("3DS authentication at authorization. Required for DEBIT/CREDIT; absent for PIX"),
    bankCode,
});

export const saleSchema = saleFields
    .superRefine((sale, ctx) => {
        if (sale.paymentMethod !== "CREDIT" && sale.installments !== 1) {
            ctx.addIssue({
                code: "custom",
                path: ["installments"],
                message: "DEBIT and PIX only accept installments = 1",
            });
        }
        const pix = sale.paymentMethod === "PIX";
        for (const field of ["cardBrand", "threeDsAuthenticated"] as const) {
            if (pix !== (sale[field] === undefined)) {
                ctx.addIssue({
                    code: "custom",
                    path: [field],
                    message: "required for DEBIT/CREDIT and forbidden for PIX",
                });
            }
        }
    })
    .meta({ id: "Sale" });

/** POST /v1/sales — body. */
export const postSalesRequestSchema = batch(saleSchema, "PostSalesRequest");
export type PostSalesRequest = z.infer<typeof postSalesRequestSchema>;

/** GET /v1/sales/:saleId — path params. */
export const getSaleRequestSchema = z.object({ saleId: id });

/** GET /v1/sales/:saleId — response (documented in OpenAPI; the controller builds it). */
export const saleDetailSchema = saleFields
    .extend({ receivables: z.array(receivableSchema), adjustments: z.array(adjustmentSchema) })
    .meta({ id: "SaleDetail" });
export type SaleDetail = z.infer<typeof saleDetailSchema>;
