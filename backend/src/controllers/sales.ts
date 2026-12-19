import type { Request, Response } from "express";
import type { BatchResult } from "../http/models/common.ts";
import { getSaleRequestSchema, postSalesRequestSchema, type SaleDetail } from "../http/models/sales.ts";
import { getSaleDetail, registerSales } from "../services/sales.ts";
import { notFound } from "../shared/exceptions.ts";

export async function postSales(req: Request, res: Response) {
    const sales = postSalesRequestSchema.parse(req.body); // ZodError -> 400 in the middleware
    res.json((await registerSales(res.locals.tenantId, sales)) satisfies BatchResult);
}

export async function getSale(req: Request, res: Response) {
    const { saleId } = getSaleRequestSchema.parse(req.params);
    const result = await getSaleDetail(res.locals.tenantId, saleId);
    if (!result) throw notFound(`Sale ${saleId} not found.`);
    res.set("X-Cache", result.cache).json(result.sale satisfies SaleDetail);
}
