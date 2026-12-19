import { z } from "zod";
import { bankCode, batch, cents, date, id } from "./common.ts";

export const receivableSchema = z
    .strictObject({
        receivableId: id,
        saleId: id,
        installmentNumber: z.int().min(1).max(12),
        expectedDate: date,
        paidDate: date.optional().describe("Absent = not paid yet"),
        grossAmountCents: cents,
        feeAmountCents: z
            .int()
            .min(0)
            .max(10 ** 13)
            .describe("Fee withheld, in cents"),
        netAmountCents: cents,
        bankCode,
    })
    .meta({
        id: "Receivable",
        description:
            "Installment to be received. The API requires neither that the sale exists nor that net = gross - fee: those mismatches are what reconciliation detects.",
    });

/** POST /v1/receivables — body. */
export const postReceivablesRequestSchema = batch(receivableSchema, "PostReceivablesRequest");
export type PostReceivablesRequest = z.infer<typeof postReceivablesRequestSchema>;
