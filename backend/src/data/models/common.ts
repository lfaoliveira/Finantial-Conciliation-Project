// Entities: what the repositories store and return. They mirror the Prisma models (prisma/schema.prisma) with
// database types converted for the application: BigInt cents -> number, Date -> ISO string, null -> absent field.
// HTTP request/response shapes live in src/http/models; the controllers are the boundary between the two.

/** Result of an idempotent batch write, per id. */
export type BatchResult = {
    received: number;
    inserted: string[];
    duplicates: string[];
    conflicts: string[];
};
