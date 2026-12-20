import { z } from "zod";
import { batch, cents, date, id } from "./common.ts";

const commonFields = {
    adjustmentId: id,
    saleId: id.describe("Adjusted sale"),
    adjustmentDate: date,
    amountCents: cents,
};

const description = z
    .strictObject({
        id: z.int().positive(),
        type: z.enum(["REFUND", "CANCELLATION", "CONTESTATION"]),
        contestedBy: z.enum(["ACQUIRER", "CARD_BRAND", "CARDHOLDER", "ISSUER", "OTHER"]).nullable().optional(),
    })
    .optional();

export const adjustmentSchema = z
    .discriminatedUnion("type", [
        z.strictObject({ type: z.literal("REFUND"), ...commonFields, description }).meta({
            id: "RefundAdjustment",
            description:
                "Amount refunded to the cardholder (the bank does not charge the customer). Accepted only if the sale exists in the tenant, passed antifraud (antifraudScore <= limit) and, for cards, was 3DS-authenticated; otherwise 422.",
        }),
        z
            .strictObject({
                type: z.literal("CANCELLATION"),
                ...commonFields,
                description,
            })
            .meta({
                id: "CancellationAdjustment",
                description:
                    "Purchase cancelled: the remaining installments go back to the merchant. amountCents = amount returned.",
            }),
        z
            .strictObject({
                type: z.literal("CONTESTATION"),
                ...commonFields,
                contestedBy: z.enum(["ACQUIRER", "CARD_BRAND", "CARDHOLDER", "ISSUER", "OTHER"]),
                description,
            })
            .meta({
                id: "ContestationAdjustment",
                description: "Transaction disputed in the financial flow. amountCents = disputed amount.",
            }),
    ])
    .meta({ id: "Adjustment" });

/** POST /v1/adjustments — body. */
export const postAdjustmentsRequestSchema = batch(adjustmentSchema, "PostAdjustmentsRequest");
export type PostAdjustmentsRequest = z.infer<typeof postAdjustmentsRequestSchema>;
