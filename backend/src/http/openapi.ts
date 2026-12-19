import { z } from "zod";
import { postAdjustmentsRequestSchema } from "./models/adjustments.ts";
import { createTokenRequestSchema, oauthErrorSchema, tokenResponseSchema } from "./models/auth.ts";
import { batchResultSchema, problemSchema } from "./models/common.ts";
import { postReceivablesRequestSchema } from "./models/receivables.ts";
import { postSalesRequestSchema, saleDetailSchema } from "./models/sales.ts";

// Schemas with .meta({ id }) are added to Zod's global registry; the document is generated from them, so the contract
// and the validation never diverge. The explicit list keeps the imports from being removed as "unused".
void [
    batchResultSchema,
    createTokenRequestSchema,
    oauthErrorSchema,
    postAdjustmentsRequestSchema,
    postReceivablesRequestSchema,
    postSalesRequestSchema,
    problemSchema,
    saleDetailSchema,
    tokenResponseSchema,
];

const ref = (id: string) => ({ $ref: `#/components/schemas/${id}` });
const problem = (description: string) => ({
    description,
    content: { "application/problem+json": { schema: ref("Problem") } },
});
const ERRORS = {
    400: problem(
        "Contract violation. `errors` lists each field with the item index in the batch (e.g. `3.grossAmountCents`)",
    ),
    401: problem("Missing, invalid or expired Bearer token"),
};
const SECURITY = [{ oauth2: [] }];

const postBatch = (tag: string, summary: string, schema: string, description: string, extra = {}) => ({
    post: {
        tags: [tag],
        summary,
        description,
        security: SECURITY,
        requestBody: { required: true, content: { "application/json": { schema: ref(schema) } } },
        responses: {
            200: { description: "Result per id", content: { "application/json": { schema: ref("BatchResult") } } },
            ...ERRORS,
            413: problem("Body larger than 1 MB"),
            ...extra,
        },
    },
});

const DESCRIPTION = `
Data ingestion for a receivables reconciliation service (sales, receivables and adjustments), isolated per tenant.

- **Authentication:** OAuth2 client credentials. \`POST /oauth/token\` returns a Bearer token tied to the client's tenant; send it as \`Authorization: Bearer <token>\`. In Swagger, use **Authorize** with the client_id and client_secret.
- **Values:** integers in cents (\`*Cents\`). Dates as \`YYYY-MM-DD\`; \`saleDate\` as ISO 8601 with offset (returned in UTC).
- **Batches:** every POST takes an array of 1 to 500 items; the whole batch is validated before storing (one invalid item = 400 and nothing stored).
- **Idempotency:** an item's identity is its id within the tenant. Identical resend = \`duplicates\`; same id with different content = \`conflicts\` (the first version is kept).
- **Strict contract:** unknown field, wrong type or broken rule = 400 with \`errors\` per field.
- **No referential integrity, on purpose:** a receivable or adjustment for a missing sale is accepted, because that mismatch is what reconciliation reports. Exception: \`REFUND\` (see adjustments).
`;

const oauthError = (description: string) => ({
    description,
    content: { "application/json": { schema: ref("OAuthError") } },
});

export const openapi = {
    openapi: "3.1.0",
    info: { title: "Reconciliation API — Ingestion", version: "1.0.0", description: DESCRIPTION.trim() },
    servers: [{ url: "http://localhost:3040", description: "Local (docker compose)" }],
    tags: [
        { name: "Auth", description: "OAuth2 client credentials" },
        { name: "Sales", description: "Sales" },
        { name: "Receivables", description: "Receivables (installments)" },
        { name: "Adjustments", description: "Refunds, cancellations and contestations" },
        { name: "Health", description: "API health" },
    ],
    components: {
        securitySchemes: {
            oauth2: { type: "oauth2", flows: { clientCredentials: { tokenUrl: "/oauth/token", scopes: {} } } },
        },
        schemas: z.toJSONSchema(z.globalRegistry, { uri: (id) => `#/components/schemas/${id}` }).schemas,
    },
    paths: {
        "/health": {
            get: {
                tags: ["Health"],
                summary: "Health of the API, Postgres and Redis",
                responses: {
                    200: { description: "Postgres ok (Redis may be unavailable: the cache fails open)" },
                    503: { description: "Postgres unavailable" },
                },
            },
        },
        "/oauth/token": {
            post: {
                tags: ["Auth"],
                summary: "Get an access token (client credentials)",
                description:
                    "Credentials in the form body or via HTTP Basic (`client_id:client_secret`). Errors follow RFC 6749.",
                requestBody: {
                    required: true,
                    content: { "application/x-www-form-urlencoded": { schema: ref("CreateTokenRequest") } },
                },
                responses: {
                    200: {
                        description: "Token issued",
                        content: { "application/json": { schema: ref("TokenResponse") } },
                    },
                    400: oauthError("invalid_request or unsupported_grant_type"),
                    401: oauthError("invalid_client"),
                },
            },
        },
        "/v1/sales": postBatch(
            "Sales",
            "Register a batch of sales",
            "PostSalesRequest",
            "DEBIT and PIX: installments = 1. cardBrand and threeDsAuthenticated are required for DEBIT/CREDIT and absent for PIX.",
        ),
        "/v1/sales/{saleId}": {
            get: {
                tags: ["Sales"],
                summary: "Get a sale with its receivables and adjustments",
                security: SECURITY,
                parameters: [
                    {
                        name: "saleId",
                        in: "path",
                        required: true,
                        schema: { type: "string", pattern: "^[A-Za-z0-9_-]{1,64}$" },
                    },
                ],
                responses: {
                    200: {
                        description:
                            "Sale found (Redis cache with TTL; invalidated when a new receivable or adjustment arrives)",
                        headers: {
                            "X-Cache": {
                                description: "HIT or MISS",
                                schema: { type: "string", enum: ["HIT", "MISS"] },
                            },
                        },
                        content: { "application/json": { schema: ref("SaleDetail") } },
                    },
                    ...ERRORS,
                    404: problem("Sale does not exist in this tenant"),
                },
            },
        },
        "/v1/receivables": postBatch(
            "Receivables",
            "Register a batch of receivables",
            "PostReceivablesRequest",
            "Accepts receivables for sales not sent yet (reconciliation reports them).",
        ),
        "/v1/adjustments": postBatch(
            "Adjustments",
            "Register a batch of adjustments",
            "PostAdjustmentsRequest",
            "`type`: REFUND (refund to the cardholder), CANCELLATION (remaining installments go back to the merchant) or CONTESTATION (requires contestedBy). A REFUND is accepted only if the sale exists, passed antifraud and, for cards, was 3DS-authenticated.",
            {
                422: problem(
                    "Ineligible REFUND. `errors` has the item index and the reason; nothing in the batch is stored",
                ),
            },
        ),
    },
};
