import { z } from "zod";

/** POST /oauth/token — form body (RFC 6749 §4.4). */
export const createTokenRequestSchema = z
    .object({
        grant_type: z.literal("client_credentials"),
        client_id: z.string().optional().describe("Optional if sent via HTTP Basic"),
        client_secret: z.string().optional().describe("Optional if sent via HTTP Basic"),
    })
    .meta({ id: "CreateTokenRequest", description: "RFC 6749 §4.4. Credentials in the body or in HTTP Basic." });

// Responses (documented in OpenAPI; the controller builds them).
export const tokenResponseSchema = z
    .object({
        access_token: z.string().describe("JWT (HS256) with the tenant; send it as `Authorization: Bearer <token>`"),
        token_type: z.literal("Bearer"),
        expires_in: z.int().describe("Seconds until expiration"),
    })
    .meta({ id: "TokenResponse" });
export type TokenResponse = z.infer<typeof tokenResponseSchema>;

export const oauthErrorSchema = z
    .object({
        error: z.enum(["invalid_request", "invalid_client", "unsupported_grant_type"]),
        error_description: z.string(),
    })
    .meta({ id: "OAuthError", description: "RFC 6749 §5.2 error." });
export type OAuthError = z.infer<typeof oauthErrorSchema>;
