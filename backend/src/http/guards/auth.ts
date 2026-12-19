import type { NextFunction, Request, Response } from "express";
import { verifyToken } from "../../services/auth.ts";
import { HttpError } from "../../shared/exceptions.ts";

/** Bearer token (RFC 6750) issued by /oauth/token; the token's tenant filters every data access. */
export function auth(req: Request, res: Response, next: NextFunction) {
    const [scheme, token] = (req.get("authorization") ?? "").split(" ");
    if (scheme?.toLowerCase() !== "bearer" || !token) {
        res.set("WWW-Authenticate", 'Bearer realm="reconciliation-api"');
        throw new HttpError(401, "Missing Bearer token. Get one at POST /oauth/token.");
    }
    const tenantId = verifyToken(token);
    if (!tenantId) {
        res.set("WWW-Authenticate", 'Bearer realm="reconciliation-api", error="invalid_token"');
        throw new HttpError(401, "Invalid or expired token.");
    }
    res.locals.tenantId = tenantId;
    next();
}
