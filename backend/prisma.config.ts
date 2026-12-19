import { existsSync } from "node:fs";
import { defineConfig } from "prisma/config";

// Prisma 7 does not read .env by itself. Locally the variables come from ../.env; in Docker, from compose.
if (existsSync("../.env")) process.loadEnvFile("../.env");

export default defineConfig({
    schema: "prisma/schema.prisma",
    migrations: { path: "prisma/migrations" },
    // `prisma generate` (at install time, also in the Docker build) needs no database; `migrate` fails if it is empty.
    datasource: { url: process.env.DATABASE_URL ?? "" },
});
