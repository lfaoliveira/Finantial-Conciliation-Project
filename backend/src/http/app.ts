import express from "express";
import { pinoHttp } from "pino-http";
import swaggerUi from "swagger-ui-express";
import { postAdjustments } from "../controllers/adjustments.ts";
import { health } from "../controllers/health.ts";
import { createToken } from "../controllers/oauth.ts";
import { postReceivables } from "../controllers/receivables.ts";
import { getSale, postSales } from "../controllers/sales.ts";
import { logger } from "../shared/logger.ts";
import { auth } from "./guards/auth.ts";
import { problem, routeNotFound } from "./middlewares/problem.ts";
import { openapi } from "./openapi.ts";

export function createApp() {
    const app = express();
    app.disable("x-powered-by");
    app.use(pinoHttp({ logger }));

    app.get("/health", health);
    app.get("/openapi.json", (_req, res) => {
        res.json(openapi);
    });
    app.use("/docs", swaggerUi.serve, swaggerUi.setup(openapi));

    app.post("/oauth/token", express.urlencoded({ extended: false, limit: "4kb" }), createToken);

    app.use("/v1", auth, express.json({ limit: "1mb" }));
    app.post("/v1/sales", postSales);
    app.get("/v1/sales/:saleId", getSale);
    app.post("/v1/receivables", postReceivables);
    app.post("/v1/adjustments", postAdjustments);

    app.use(routeNotFound);
    app.use(problem);
    return app;
}
