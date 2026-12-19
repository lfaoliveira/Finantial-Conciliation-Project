import { createClient } from "redis";
import { env } from "../config/env.ts";
import { logger } from "./logger.ts";

// ponytail: the cache fails open. With Redis down, the API answers straight from Postgres (just slower).
// disableOfflineQueue makes commands fail immediately instead of waiting for a reconnect.
const redis = createClient({ url: env.redisUrl, disableOfflineQueue: true });
redis.on("error", (err: Error) => logger.warn({ error: err.message }, "Redis unavailable"));
/** Resolves when the first connection attempt ends (or fails); the client reconnects on its own afterwards. */
export const cacheReady = redis.connect().then(
    () => true,
    () => false,
);

async function safe<T>(operation: () => Promise<T>): Promise<T | null> {
    try {
        return await operation();
    } catch {
        return null;
    }
}

export const cacheGet = (key: string) => safe(() => redis.get(key));
export const cacheSet = (key: string, value: string) => safe(() => redis.setEx(key, env.cacheTtlSeconds, value));
export const cacheDel = (keys: string[]) => (keys.length ? safe(() => redis.del(keys)) : Promise.resolve(null));
export const cachePing = () => safe(() => redis.ping());
export const closeCache = () => safe(async () => redis.destroy());
