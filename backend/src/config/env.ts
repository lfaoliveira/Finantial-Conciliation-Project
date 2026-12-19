import { z } from "zod";

const oauthClientsSchema = z.string().transform((text, ctx) => {
    const clients = text.split(",").map((pair) => {
        const i = pair.indexOf(":");
        const clientId = pair.slice(0, i).trim();
        const secret = pair.slice(i + 1).trim();
        if (i < 1 || !clientId || !secret) {
            ctx.addIssue({
                code: "custom",
                message: "OAUTH_CLIENTS must have the format client:secret,client:secret",
            });
            return z.NEVER;
        }
        return { clientId, secret };
    });
    return clients;
});

export const envSchema = z
    .object({
        PORT: z.coerce.number().default(3040),
        DATABASE_URL: z.string().min(1),
        REDIS_URL: z.string().min(1),
        CACHE_TTL_SECONDS: z.coerce.number().default(60),
        REFUND_MAX_ANTIFRAUD_SCORE: z.coerce.number().default(70),
        OAUTH_CLIENTS: oauthClientsSchema,
        JWT_SECRET: z.string().min(32, { error: "JWT_SECRET must have at least 32 characters" }),
        TOKEN_TTL_SECONDS: z.coerce.number().default(3600),
    })
    .transform((values) => ({
        port: values.PORT,
        databaseUrl: values.DATABASE_URL,
        redisUrl: values.REDIS_URL,
        cacheTtlSeconds: values.CACHE_TTL_SECONDS,
        refundMaxAntifraudScore: values.REFUND_MAX_ANTIFRAUD_SCORE,
        oauthClients: values.OAUTH_CLIENTS,
        jwtSecret: values.JWT_SECRET,
        tokenTtlSeconds: values.TOKEN_TTL_SECONDS,
    }));

export const env = envSchema.parse(process.env);
