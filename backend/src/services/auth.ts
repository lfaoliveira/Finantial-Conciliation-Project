import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { env } from "../config/env.ts";

const HEADER = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
const ISSUER = "reconciliation-api";

/** Constant-time comparison (hashing equalizes the lengths, as timingSafeEqual requires). */
export function sameSecret(a: string, b: string): boolean {
    const hash = (text: string) => createHash("sha256").update(text).digest();
    return timingSafeEqual(hash(a), hash(b));
}

const sign = (data: string) => createHmac("sha256", env.jwtSecret).update(data).digest("base64url");
const now = () => Math.floor(Date.now() / 1000);

/** Signs a JWT HS256. Exported for tests (e.g. an already expired token). */
export function signToken(claims: Record<string, unknown>): string {
    const payload = Buffer.from(JSON.stringify(claims)).toString("base64url");
    return `${HEADER}.${payload}.${sign(`${HEADER}.${payload}`)}`;
}

/**
 * Checks the client credentials and issues an access token with the tenant (client_id = tenant id).
 * Returns null for an unknown client or a wrong secret (the controller answers invalid_client).
 * ponytail: hand-written HS256 JWT on node:crypto (no dependency); fine while the API is the only issuer and
 * verifier. Evolution: RS256/JWKS (e.g. `jose`) when another service has to verify tokens.
 */
export function issueToken(clientId: string, clientSecret: string): { accessToken: string; expiresIn: number } | null {
    const client = env.oauthClients.find((c) => c.clientId === clientId);
    // compares even when the client does not exist, so the response time does not reveal valid client_ids
    const valid = sameSecret(clientSecret, client?.secret ?? "\0no-client") && client !== undefined;
    if (!valid) return null;
    const iat = now();
    const accessToken = signToken({
        iss: ISSUER,
        sub: clientId,
        tenant: clientId,
        iat,
        exp: iat + env.tokenTtlSeconds,
    });
    return { accessToken, expiresIn: env.tokenTtlSeconds };
}

/** Returns the tenant of a valid token, or null (bad format, other algorithm, bad signature, expired). */
export function verifyToken(token: string): string | null {
    const [header, payload, signature, ...rest] = token.split(".");
    if (rest.length || header !== HEADER || !payload || !signature) return null; // also rejects alg "none"
    if (!sameSecret(signature, sign(`${header}.${payload}`))) return null;
    try {
        const claims = JSON.parse(Buffer.from(payload, "base64url").toString());
        const fresh = typeof claims.exp === "number" && claims.exp > now();
        return fresh && claims.iss === ISSUER && typeof claims.tenant === "string" ? claims.tenant : null;
    } catch {
        return null;
    }
}
