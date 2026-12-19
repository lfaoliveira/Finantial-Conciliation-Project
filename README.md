# Receivables reconciliation — end to end

A personal Data Engineering, Analytics and Data Science project about financial reconciliation. A reconciliation
service receives, from each client (tenant), their **sales**, **receivables** (installments) and **adjustments**
(refunds, cancellations and contestations). A data pipeline then shows where the money that was expected and the
money that was actually received don't match.

This is **Part 1**: the ingestion API, the loader script and the contract documentation.

```text
Dados-LinkedIn/
├─ backend/      Express + TypeScript API (Prisma + Postgres, Redis); layers Model → Repository → Service → Controller
├─ loader/       Python script that feeds the API via POST
├─ docs/         openapi.json (generated) and Bruno collection
└─ docker-compose.yml
```

## Running it

```bash
cp .env.example .env
docker compose up -d --build --wait          # postgres, redis and the api (applies migrations) at http://localhost:3040
```

- Swagger: <http://localhost:3040/docs>. Click **Authorize** and use `tenant-a` / `dev-secret-a` (client credentials).
  The OpenAPI document is served at `/openapi.json` and saved to `docs/openapi.json`.
- Sample load: `cd loader && CLIENT_ID=tenant-a CLIENT_SECRET=dev-secret-a uv run load.py examples/sample.json`.
  Running it twice is safe: repeated items come back as `duplicates`.
- Bruno: open the `docs/bruno` folder in the app, pick the `Local` environment and set the `clientSecret` secret to
  `dev-secret-a`. Run **Auth → Get token** first; the other requests inherit the Bearer token.

Development, inside `backend/`:

```bash
pnpm install       # also generates the Prisma client (src/generated, not versioned)
docker compose up -d --wait postgres redis   # the tests hit the real database and cache
pnpm db:migrate    # applies prisma/migrations
pnpm test          # integration tests (node:test)
pnpm typecheck && pnpm check
pnpm openapi       # regenerates docs/openapi.json; a test fails if it is out of date
pnpm dev           # API with --watch
```

Schema changes: edit `prisma/schema.prisma`, run `pnpm db:migration --name <change>` (creates the SQL without
applying it), add any CHECK constraint by hand to the generated `migration.sql`, then `pnpm db:migrate`.

## Contract

| Route | Body | Response |
|---|---|---|
| `POST /oauth/token` | form: `grant_type=client_credentials`, `client_id`, `client_secret` (or HTTP Basic) | `TokenResponse` |
| `POST /v1/sales` | array (1–500) of `Sale` | `BatchResult` |
| `POST /v1/receivables` | array (1–500) of `Receivable` | `BatchResult` |
| `POST /v1/adjustments` | array (1–500) of `Adjustment` | `BatchResult` (422 if any `REFUND` is ineligible) |
| `GET /v1/sales/{saleId}` | — | `SaleDetail` with an `X-Cache: HIT\|MISS` header |
| `GET /health` | — | `{postgres, redis}` (503 if Postgres is down) |

General rules:

- **Authentication:** OAuth2 client credentials. `/oauth/token` returns a JWT (HS256, `TOKEN_TTL_SECONDS`) tied to the
  client's tenant (the `client_id` is the tenant id); send it as `Authorization: Bearer <token>`. Clients are
  configured in `OAUTH_CLIENTS` and token-endpoint errors follow RFC 6749 (`invalid_client`, ...).
- **Strict contract:** an unknown field, a wrong type or a broken rule returns 400 as `application/problem+json`, with
  one `errors` entry per field (e.g. `3.grossAmountCents`). A single invalid item rejects the whole batch.
- **Formats:** amounts are integers in cents. Dates are `YYYY-MM-DD`. `saleDate` is ISO 8601 with an offset and is
  returned in UTC.
- **Idempotency:** a new id goes to `inserted`; the same id with the same content goes to `duplicates`; the same id
  with different content goes to `conflicts`, and the first version is kept.
- **No referential integrity, on purpose:** a receivable or adjustment for a sale that doesn't exist is accepted,
  because that mismatch is exactly what reconciliation reports.

Adjustment types:

- `REFUND`: money returned to the cardholder. Accepted only if the sale exists, has
  `antifraudScore <= REFUND_MAX_ANTIFRAUD_SCORE` and, for cards, was 3DS-authenticated.
- `CANCELLATION`: the remaining installments go back to the merchant.
- `CONTESTATION`: requires `contestedBy`.

**Cache:** `GET /v1/sales/{id}` is cached in Redis with a TTL (`CACHE_TTL_SECONDS`). The cache is invalidated when a
new receivable or adjustment arrives for that sale. If Redis goes down, the API keeps answering straight from Postgres.

## Roadmap

1. ~~Ingestion API, Swagger, Bruno and loader~~
2. ~~OAuth2 authentication (client credentials) and Prisma (ORM + migrations)~~
3. Postgres → S3 extraction (bronze)
4. Databricks/Delta: bronze → silver → gold and reconciliation rules
5. Analysis and public dashboard
6. ML model (MLflow)
7. Terraform (AWS) and GitHub Actions
