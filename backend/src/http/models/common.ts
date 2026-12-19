import { z } from "zod";

// Shared field rules of the HTTP contract.
export const id = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/, "use 1 to 64 characters: letters, digits, _ or -");
export const cents = z
    .int()
    .positive()
    .max(10 ** 13)
    .describe("Integer amount in cents");
export const date = z.iso.date().describe("Date YYYY-MM-DD");
export const bankCode = z
    .string()
    .regex(/^\d{3}$/, "3-digit COMPE code")
    .describe("Bank COMPE code");

/** Body of every batch POST: an array of 1 to 500 items. */
export const batch = <T extends z.ZodType>(item: T, name: string) => z.array(item).min(1).max(500).meta({ id: name });

// Responses (documented in OpenAPI; the controllers build them).
export const batchResultSchema = z
    .object({
        received: z.int(),
        inserted: z.array(z.string()).describe("Ids stored now"),
        duplicates: z.array(z.string()).describe("Same id and same content as a previous request: nothing changed"),
        conflicts: z.array(z.string()).describe("Same id with different content: the first version was kept"),
    })
    .meta({ id: "BatchResult" });
export type BatchResult = z.infer<typeof batchResultSchema>;

export const problemSchema = z
    .object({
        type: z.string(),
        title: z.string(),
        status: z.int(),
        detail: z.string(),
        errors: z.array(z.object({ field: z.string(), message: z.string() })).optional(),
    })
    .meta({ id: "Problem", description: "RFC 9457. On 400/422, `errors` has one entry per invalid field." });
