import type { Request, Response } from "express";
import { postAdjustmentsRequestSchema } from "../http/models/adjustments.ts";
import type { BatchResult } from "../http/models/common.ts";
import { registerAdjustments } from "../services/adjustments.ts";

export async function postAdjustments(req: Request, res: Response) {
    const items = postAdjustmentsRequestSchema.parse(req.body);
    res.json((await registerAdjustments(res.locals.tenantId, items)) satisfies BatchResult);
}
