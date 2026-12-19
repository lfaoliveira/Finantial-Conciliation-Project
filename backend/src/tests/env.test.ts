import assert from "node:assert/strict";
import { test } from "node:test";

Object.assign(process.env, {
    PORT: "3040",
    DATABASE_URL: "postgresql://localhost/reconciliation",
    REDIS_URL: "redis://localhost:6379",
    CACHE_TTL_SECONDS: "60",
    REFUND_MAX_ANTIFRAUD_SCORE: "70",
    OAUTH_CLIENTS: "test:secret",
    JWT_SECRET: "test-jwt-secret-with-at-least-32-characters",
    TOKEN_TTL_SECONDS: "3600",
});
const { envSchema } = await import("../config/env.ts");

const requiredEnvironment = {
    DATABASE_URL: "postgresql://localhost/reconciliation",
    REDIS_URL: "redis://localhost:6379",
    OAUTH_CLIENTS: " client-a : secret-a ,client-b:secret:b ",
    JWT_SECRET: "test-jwt-secret-with-at-least-32-characters",
};

test("validates environment variables and applies defaults", () => {
    assert.deepEqual(envSchema.parse(requiredEnvironment), {
        port: 3040,
        databaseUrl: requiredEnvironment.DATABASE_URL,
        redisUrl: requiredEnvironment.REDIS_URL,
        cacheTtlSeconds: 60,
        refundMaxAntifraudScore: 70,
        oauthClients: [
            { clientId: "client-a", secret: "secret-a" },
            { clientId: "client-b", secret: "secret:b" },
        ],
        jwtSecret: requiredEnvironment.JWT_SECRET,
        tokenTtlSeconds: 3600,
    });
});

test("rejects malformed clients, short JWT secrets, and non-numeric settings", () => {
    assert.throws(() => envSchema.parse({ ...requiredEnvironment, OAUTH_CLIENTS: "invalid" }));
    assert.throws(() => envSchema.parse({ ...requiredEnvironment, JWT_SECRET: "too-short" }));
    assert.throws(() => envSchema.parse({ ...requiredEnvironment, PORT: "not-a-number" }));
});
