import type { Request, Response } from "express";
import type { BatchResult } from "../http/models/common.ts";
import { postReceivablesRequestSchema } from "../http/models/receivables.ts";
import { registerReceivables } from "../services/receivables.ts";

export async function postReceivables(req: Request, res: Response) {
    const items = postReceivablesRequestSchema.parse(req.body);
    res.json((await registerReceivables(res.locals.tenantId, items)) satisfies BatchResult);
}
