import { env } from "./config/env.ts";
import { createApp } from "./http/app.ts";
import { closeCache } from "./shared/cache.ts";
import { prisma } from "./shared/db.ts";
import { logger } from "./shared/logger.ts";

const server = createApp().listen(env.port, () => logger.info({ port: env.port }, "API listening"));

function shutdown(signal: string) {
    logger.info({ signal }, "shutting down");
    server.close(async () => {
        await Promise.all([prisma.$disconnect(), closeCache()]);
        process.exit(0);
    });
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
