import type { Request, Response } from "express";
import { databaseAvailable } from "../data/repositories/common.ts";
import { cachePing } from "../shared/cache.ts";

/** 503 only if Postgres is down: without Redis the API still works (the cache fails open). */
export async function health(_req: Request, res: Response) {
    const [postgres, redis] = await Promise.all([databaseAvailable(), cachePing()]);
    res.status(postgres ? 200 : 503).json({
        postgres: postgres ? "ok" : "unavailable",
        redis: redis ? "ok" : "unavailable",
    });
}
