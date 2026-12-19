import type { Request, Response } from "express";
import { createTokenRequestSchema, type OAuthError, type TokenResponse } from "../http/models/auth.ts";
import { issueToken } from "../services/auth.ts";

/** HTTP Basic "client_id:client_secret" (RFC 6749 §2.3.1: both are form-urlencoded inside the Basic value). */
function basicCredentials(header: string | undefined) {
    const [scheme, value] = (header ?? "").split(" ");
    if (scheme?.toLowerCase() !== "basic" || !value) return undefined;
    const decoded = Buffer.from(value, "base64").toString();
    const i = decoded.indexOf(":");
    if (i < 0) return undefined;
    return { id: decodeURIComponent(decoded.slice(0, i)), secret: decodeURIComponent(decoded.slice(i + 1)) };
}

/** Token endpoint errors follow RFC 6749 §5.2 (not problem+json), as OAuth2 clients expect. */
function fail(res: Response, status: number, error: OAuthError) {
    if (status === 401) res.set("WWW-Authenticate", 'Basic realm="reconciliation-api"');
    res.status(status).set("Cache-Control", "no-store").json(error);
}

/** POST /oauth/token — OAuth2 client credentials grant. */
export function createToken(req: Request, res: Response) {
    const body = createTokenRequestSchema.safeParse(req.body ?? {});
    if (!body.success) {
        const grant = req.body?.grant_type;
        return grant
            ? fail(res, 400, {
                  error: "unsupported_grant_type",
                  error_description: "Only client_credentials is supported.",
              })
            : fail(res, 400, { error: "invalid_request", error_description: "grant_type is required." });
    }
    const basic = basicCredentials(req.get("authorization"));
    const clientId = basic?.id ?? body.data.client_id;
    const clientSecret = basic?.secret ?? body.data.client_secret;
    if (!clientId || !clientSecret) {
        return fail(res, 401, { error: "invalid_client", error_description: "Client credentials are missing." });
    }
    const token = issueToken(clientId, clientSecret);
    if (!token) return fail(res, 401, { error: "invalid_client", error_description: "Invalid client credentials." });
    const response: TokenResponse = {
        access_token: token.accessToken,
        token_type: "Bearer",
        expires_in: token.expiresIn,
    };
    res.set("Cache-Control", "no-store").json(response);
}
