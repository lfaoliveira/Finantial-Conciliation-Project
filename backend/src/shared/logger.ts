import { pino } from "pino";

// JSON to stdout. The API key never goes to the log.
export const logger = pino({
    level: process.env.LOG_LEVEL ?? "info",
    redact: ['req.headers["x-api-key"]'],
});
