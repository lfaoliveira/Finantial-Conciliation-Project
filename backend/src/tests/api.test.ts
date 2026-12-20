import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";

// Real integration: requires `docker compose up -d --wait postgres redis`, migrations applied (`pnpm db:migrate`)
// and ../.env (DATABASE_URL, REDIS_URL). Uses its own tenants (test-*), so development data is not deleted.
Object.assign(process.env, {
    OAUTH_CLIENTS: "test-a:secret-test-a,test-b:secret-test-b",
    JWT_SECRET: "test-jwt-secret-with-at-least-32-characters",
    REFUND_MAX_ANTIFRAUD_SCORE: "70",
    LOG_LEVEL: process.env.DEBUG_LOG ?? "silent",
});
const { createApp } = await import("../http/app.ts");
const { prisma } = await import("../shared/db.ts");
const { cacheReady, cacheDel, closeCache } = await import("../shared/cache.ts");
const { signToken } = await import("../services/auth.ts");

const server = createApp().listen(0);
let base = "";

const tokenRequest = (body: Record<string, string>, headers: Record<string, string> = {}) =>
    fetch(`${base}/oauth/token`, { method: "POST", headers, body: new URLSearchParams(body) });
async function bearer(clientId: string, secret: string) {
    const r = await tokenRequest({ grant_type: "client_credentials", client_id: clientId, client_secret: secret });
    return { authorization: `Bearer ${(await r.json()).access_token}`, "content-type": "application/json" };
}

let A: Record<string, string> = {};
let B: Record<string, string> = {};
before(async () => {
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const tenants = { tenantId: { startsWith: "test-" } };
    await Promise.all([
        prisma.sale.deleteMany({ where: tenants }),
        prisma.receivable.deleteMany({ where: tenants }),
        prisma.adjustment.deleteMany({ where: tenants }),
    ]);
    await cacheReady;
    await cacheDel(["sale:test-a:T-V-1", "sale:test-b:T-V-1"]);
    A = await bearer("test-a", "secret-test-a");
    B = await bearer("test-b", "secret-test-b");
});
after(async () => {
    server.close();
    await prisma.$disconnect();
    await closeCache();
});

const post = (route: string, body: unknown, headers: Record<string, string> = A) =>
    fetch(`${base}${route}`, { method: "POST", headers, body: JSON.stringify(body) });
const get = (route: string, headers: Record<string, string> = A) => fetch(`${base}${route}`, { headers });
const errorFields = async (r: Response) => (await r.json()).errors.map((e: { field: string }) => e.field);

const SALE = {
    saleId: "T-V-1",
    merchantCnpj: "12345678000195",
    saleDate: "2026-12-01T14:30:00-03:00",
    paymentMethod: "CREDIT",
    cardBrand: "VISA",
    installments: 3,
    grossAmountCents: 30000,
    mdrBps: 299,
    antifraudScore: 10,
    threeDsAuthenticated: true,
    bankCode: "001",
};
const sale = (changes: Record<string, unknown>) => ({ ...SALE, ...changes });
const PIX = sale({
    saleId: "T-V-2",
    paymentMethod: "PIX",
    cardBrand: undefined,
    threeDsAuthenticated: undefined,
    installments: 1,
});

test("oauth token: client credentials in the body or via Basic; RFC 6749 errors", async () => {
    const ok = await tokenRequest({
        grant_type: "client_credentials",
        client_id: "test-a",
        client_secret: "secret-test-a",
    });
    assert.equal(ok.status, 200);
    assert.equal(ok.headers.get("cache-control"), "no-store");
    const token = await ok.json();
    assert.equal(token.token_type, "Bearer");
    assert.equal(token.expires_in, 3600);
    assert.equal(token.access_token.split(".").length, 3);

    const basic = `Basic ${Buffer.from("test-b:secret-test-b").toString("base64")}`;
    assert.equal((await tokenRequest({ grant_type: "client_credentials" }, { authorization: basic })).status, 200);

    const cases: [Record<string, string>, number, string][] = [
        [{ grant_type: "client_credentials", client_id: "test-a", client_secret: "wrong" }, 401, "invalid_client"],
        [
            { grant_type: "client_credentials", client_id: "nobody", client_secret: "secret-test-a" },
            401,
            "invalid_client",
        ],
        [{ grant_type: "client_credentials" }, 401, "invalid_client"],
        [
            { grant_type: "password", client_id: "test-a", client_secret: "secret-test-a" },
            400,
            "unsupported_grant_type",
        ],
        [{ client_id: "test-a", client_secret: "secret-test-a" }, 400, "invalid_request"],
    ];
    for (const [body, status, error] of cases) {
        const r = await tokenRequest(body);
        assert.equal(r.status, status, error);
        assert.equal((await r.json()).error, error);
    }
});

test("missing, wrong, tampered, expired or alg=none Bearer = 401 problem+json", async () => {
    const [header, payload] = A.authorization.slice(7).split(".");
    const claims = JSON.parse(Buffer.from(payload, "base64url").toString());
    const forged = Buffer.from(JSON.stringify({ ...claims, tenant: "test-b" })).toString("base64url");
    const none = Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString("base64url");
    const expired = signToken({ ...claims, exp: claims.iat - 1 });
    const invalid = [
        undefined,
        "Bearer not-a-jwt",
        `Bearer ${header}.${forged}.${A.authorization.split(".")[2]}`,
        `Bearer ${none}.${payload}.`,
        `Bearer ${expired}`,
        `Basic ${Buffer.from("test-a:secret-test-a").toString("base64")}`,
    ];
    for (const authorization of invalid) {
        const r = await get("/v1/sales/T-V-1", authorization ? { authorization } : {});
        assert.equal(r.status, 401, authorization);
        assert.match(r.headers.get("content-type")!, /application\/problem\+json/);
        assert.match(r.headers.get("www-authenticate")!, /^Bearer/);
    }
});

test("unknown route = 404 problem+json", async () => {
    const r = await get("/does-not-exist");
    assert.equal(r.status, 404);
    assert.match(r.headers.get("content-type")!, /application\/problem\+json/);
});

test("health with postgres and redis ok", async () => {
    const r = await get("/health");
    assert.equal(r.status, 200);
    assert.deepEqual(await r.json(), { postgres: "ok", redis: "ok" });
});

test("sales: inserts; identical resend = duplicate; same id with different content = conflict", async () => {
    const refundSales = [
        sale({ saleId: "T-V-3", antifraudScore: 90 }),
        sale({ saleId: "T-V-4", threeDsAuthenticated: false }),
    ];
    const r1 = await post("/v1/sales", [SALE, PIX, ...refundSales]);
    assert.equal(r1.status, 200);
    assert.deepEqual(await r1.json(), {
        received: 4,
        inserted: ["T-V-1", "T-V-2", "T-V-3", "T-V-4"],
        duplicates: [],
        conflicts: [],
    });

    // same instant in another offset = same content
    const r2 = await post("/v1/sales", [sale({ saleDate: "2026-12-01T17:30:00Z" }), { ...PIX, grossAmountCents: 999 }]);
    assert.deepEqual(await r2.json(), { received: 2, inserted: [], duplicates: ["T-V-1"], conflicts: ["T-V-2"] });
});

test("strict contract: each violation = 400 naming the field, and nothing is stored", async () => {
    const cases: [unknown, string][] = [
        [sale({ saleId: "T-X", installments: 3, paymentMethod: "DEBIT" }), "0.installments"],
        [sale({ saleId: "T-X", paymentMethod: "PIX", installments: 1 }), "0.cardBrand"],
        [sale({ saleId: "T-X", threeDsAuthenticated: undefined }), "0.threeDsAuthenticated"],
        [sale({ saleId: "T-X", antifraudScore: 101 }), "0.antifraudScore"],
        [sale({ saleId: "T-X", discount: 10 }), "0.discount"],
        [sale({ saleId: "T-X", grossAmountCents: 100.5 }), "0.grossAmountCents"],
        [sale({ saleId: "T-X", grossAmountCents: "100" }), "0.grossAmountCents"],
        [sale({ saleId: "T-X", saleDate: "2026-12-01T14:30:00" }), "0.saleDate"],
        [sale({ saleId: "T-X", merchantCnpj: "123" }), "0.merchantCnpj"],
        [sale({ saleId: "T X" }), "0.saleId"],
    ];
    for (const [item, field] of cases) {
        const r = await post("/v1/sales", [item]);
        assert.equal(r.status, 400, field);
        const fields = await errorFields(r);
        assert.ok(fields.includes(field), `${field}: ${fields}`);
    }
    // batch with 1 valid + 1 invalid item: nothing stored
    assert.equal((await post("/v1/sales", [sale({ saleId: "T-OK" }), sale({ saleId: "T X" })])).status, 400);
    assert.equal((await post("/v1/sales", [])).status, 400);
    const tooBig = Array.from({ length: 501 }, (_, i) => sale({ saleId: `T-L-${i}` }));
    assert.equal((await post("/v1/sales", tooBig)).status, 400);
    assert.equal((await post("/v1/sales", SALE)).status, 400); // object instead of array
    const malformed = await fetch(`${base}/v1/sales`, { method: "POST", headers: A, body: "[{" });
    assert.equal(malformed.status, 400);
    const stored = await prisma.sale.count({ where: { tenantId: "test-a", saleId: { in: ["T-X", "T-OK"] } } });
    assert.equal(stored, 0);
});

const RECEIVABLE = {
    receivableId: "T-R-1",
    saleId: "T-V-1",
    installmentNumber: 1,
    expectedDate: "2027-01-01",
    grossAmountCents: 10000,
    feeAmountCents: 299,
    netAmountCents: 9701,
    bankCode: "001",
};

test("receivable for a missing sale is accepted (reconciliation reports it)", async () => {
    const orphan = { ...RECEIVABLE, receivableId: "T-R-ORPHAN", saleId: "T-V-MISSING" };
    const r = await post("/v1/receivables", [RECEIVABLE, orphan]);
    assert.equal(r.status, 200);
    assert.deepEqual((await r.json()).inserted, ["T-R-1", "T-R-ORPHAN"]);
    const twice = { ...RECEIVABLE, receivableId: "T-R-TWICE", saleId: "T-V-OTHER" };
    const sameBatch = await post("/v1/receivables", [twice, twice, { ...twice, netAmountCents: 1 }]);
    assert.deepEqual(await sameBatch.json(), {
        received: 3,
        inserted: ["T-R-TWICE"],
        duplicates: ["T-R-TWICE"],
        conflicts: ["T-R-TWICE"],
    });
    const invalid = await post("/v1/receivables", [
        { ...RECEIVABLE, receivableId: "T-R-X", expectedDate: "2027-02-30" },
    ]);
    assert.equal(invalid.status, 400);
});

const adjustment = (type: string, adjustmentId: string, saleId: string, extra = {}) => ({
    type,
    adjustmentId,
    saleId,
    adjustmentDate: "2026-12-10",
    amountCents: 10000,
    ...extra,
});

test("adjustments: cancellation and contestation; fields outside the type = 400", async () => {
    const r = await post("/v1/adjustments", [
        adjustment("CONTESTATION", "T-A-1", "T-V-1", {
            contestedBy: "CARD_BRAND",
            description: { id: 1, type: "CONTESTATION", contestedBy: "CARD_BRAND" },
        }),
        adjustment("CANCELLATION", "T-A-2", "T-V-MISSING"),
    ]);
    assert.equal(r.status, 200);
    assert.deepEqual((await r.json()).inserted, ["T-A-1", "T-A-2"]);

    const cases: [unknown, string][] = [
        [adjustment("CONTESTATION", "T-A-X", "T-V-1"), "0.contestedBy"],
        [adjustment("CONTESTATION", "T-A-X", "T-V-1", { contestedBy: "BANK" }), "0.contestedBy"],
        [adjustment("CANCELLATION", "T-A-X", "T-V-1", { contestedBy: "ISSUER" }), "0.contestedBy"],
        [adjustment("ACCOUNTING", "T-A-X", "T-V-1"), "0.type"],
        [adjustment("REFUND", "T-A-X", "T-V-1", { description: { id: "1", type: "REFUND" } }), "0.description.id"],
        [{ ...adjustment("REFUND", "T-A-X", "T-V-1"), saleId: undefined }, "0.saleId"],
    ];
    for (const [item, field] of cases) {
        const response = await post("/v1/adjustments", [item]);
        assert.equal(response.status, 400, field);
        const fields = await errorFields(response);
        assert.ok(fields.includes(field), `${field}: ${fields}`);
    }
});

test("REFUND: only for an existing sale that passed antifraud and has 3DS (PIX: score only); else 422 and nothing stored", async () => {
    const rejected = await post("/v1/adjustments", [
        adjustment("REFUND", "T-RF-OK", "T-V-1"), // eligible, but the whole batch is rejected
        adjustment("REFUND", "T-RF-1", "T-V-3"), // score 90 > 70
        adjustment("REFUND", "T-RF-2", "T-V-4"), // no 3DS
        adjustment("REFUND", "T-RF-3", "T-V-MISSING"),
    ]);
    assert.equal(rejected.status, 422);
    const body = await rejected.json();
    assert.deepEqual(
        body.errors.map((e: { field: string }) => e.field),
        ["1.saleId", "2.saleId", "3.saleId"],
    );
    assert.match(body.errors[0].message, /antifraud/);
    assert.match(body.errors[1].message, /3DS/);
    assert.equal(await prisma.adjustment.count({ where: { adjustmentId: { startsWith: "T-RF-" } } }), 0);

    const accepted = await post("/v1/adjustments", [
        adjustment("REFUND", "T-RF-OK", "T-V-1"),
        adjustment("REFUND", "T-RF-PIX", "T-V-2"),
    ]);
    assert.equal(accepted.status, 200);
    assert.deepEqual((await accepted.json()).inserted, ["T-RF-OK", "T-RF-PIX"]);
});

test("get sale: MISS, then HIT; a new adjustment invalidates the cache", async () => {
    await cacheDel(["sale:test-a:T-V-1"]);
    const r1 = await get("/v1/sales/T-V-1");
    assert.equal(r1.status, 200);
    assert.equal(r1.headers.get("x-cache"), "MISS");
    const v1 = await r1.json();
    assert.equal(v1.saleDate, "2026-12-01T17:30:00.000Z");
    assert.equal(v1.grossAmountCents, 30000);
    assert.equal(v1.threeDsAuthenticated, true);
    assert.equal(v1.receivables.length, 1);
    assert.equal(v1.receivables[0].paidDate, undefined); // nulls do not leak
    assert.deepEqual(
        v1.adjustments.map((a: { type: string }) => a.type),
        ["CONTESTATION", "REFUND"],
    );
    assert.equal(v1.adjustments[1].contestedBy, undefined);

    const r2 = await get("/v1/sales/T-V-1");
    assert.equal(r2.headers.get("x-cache"), "HIT");
    assert.deepEqual(await r2.json(), v1);

    assert.equal((await post("/v1/adjustments", [adjustment("CANCELLATION", "T-A-3", "T-V-1")])).status, 200);
    const r3 = await get("/v1/sales/T-V-1");
    assert.equal(r3.headers.get("x-cache"), "MISS");
    assert.equal((await r3.json()).adjustments.length, 3);
});

test("tenant isolation: B cannot see A's sale and may reuse the same id", async () => {
    assert.equal((await get("/v1/sales/T-V-1", B)).status, 404);
    assert.deepEqual((await (await post("/v1/sales", [SALE], B)).json()).inserted, ["T-V-1"]);
});

test("docs/openapi.json is up to date with the code (run `pnpm openapi`)", async () => {
    const { openapi } = await import("../http/openapi.ts");
    const published = JSON.parse(readFileSync(new URL("../../../docs/openapi.json", import.meta.url), "utf-8"));
    assert.deepEqual(published, JSON.parse(JSON.stringify(openapi)));
    for (const id of ["Sale", "Receivable", "Adjustment", "RefundAdjustment", "SaleDetail", "BatchResult", "Problem"]) {
        assert.ok(id in published.components.schemas, id);
    }
});
