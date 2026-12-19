-- CreateEnum
CREATE TYPE "PaymentMethod" AS ENUM ('DEBIT', 'CREDIT', 'PIX');

-- CreateEnum
CREATE TYPE "CardBrand" AS ENUM ('VISA', 'MASTERCARD', 'ELO', 'AMEX');

-- CreateEnum
CREATE TYPE "AdjustmentType" AS ENUM ('REFUND', 'CANCELLATION', 'CONTESTATION');

-- CreateEnum
CREATE TYPE "ContestedBy" AS ENUM ('ACQUIRER', 'CARD_BRAND', 'CARDHOLDER', 'ISSUER', 'OTHER');

-- CreateTable
CREATE TABLE "sales" (
    "tenant_id" TEXT NOT NULL,
    "sale_id" TEXT NOT NULL,
    "merchant_cnpj" CHAR(14) NOT NULL,
    "sale_date" TIMESTAMPTZ(3) NOT NULL,
    "payment_method" "PaymentMethod" NOT NULL,
    "card_brand" "CardBrand",
    "installments" SMALLINT NOT NULL,
    "gross_amount_cents" BIGINT NOT NULL,
    "mdr_bps" SMALLINT NOT NULL,
    "antifraud_score" SMALLINT NOT NULL,
    "three_ds_authenticated" BOOLEAN,
    "bank_code" CHAR(3) NOT NULL,
    "payload_hash" CHAR(64) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sales_pkey" PRIMARY KEY ("tenant_id","sale_id")
);

-- CreateTable
CREATE TABLE "receivables" (
    "tenant_id" TEXT NOT NULL,
    "receivable_id" TEXT NOT NULL,
    "sale_id" TEXT NOT NULL,
    "installment_number" SMALLINT NOT NULL,
    "expected_date" DATE NOT NULL,
    "paid_date" DATE,
    "gross_amount_cents" BIGINT NOT NULL,
    "fee_amount_cents" BIGINT NOT NULL,
    "net_amount_cents" BIGINT NOT NULL,
    "bank_code" CHAR(3) NOT NULL,
    "payload_hash" CHAR(64) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "receivables_pkey" PRIMARY KEY ("tenant_id","receivable_id")
);

-- CreateTable
CREATE TABLE "adjustments" (
    "tenant_id" TEXT NOT NULL,
    "adjustment_id" TEXT NOT NULL,
    "type" "AdjustmentType" NOT NULL,
    "sale_id" TEXT NOT NULL,
    "adjustment_date" DATE NOT NULL,
    "amount_cents" BIGINT NOT NULL,
    "contested_by" "ContestedBy",
    "payload_hash" CHAR(64) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "adjustments_pkey" PRIMARY KEY ("tenant_id","adjustment_id")
);

-- CreateIndex
CREATE INDEX "receivables_tenant_id_sale_id_idx" ON "receivables"("tenant_id", "sale_id");

-- CreateIndex
CREATE INDEX "adjustments_tenant_id_sale_id_idx" ON "adjustments"("tenant_id", "sale_id");

-- Rules Prisma cannot express in schema.prisma (added by hand to the generated migration).
ALTER TABLE "sales"
    ADD CONSTRAINT "sales_installments_range" CHECK ("installments" BETWEEN 1 AND 12),
    ADD CONSTRAINT "sales_gross_positive" CHECK ("gross_amount_cents" > 0),
    ADD CONSTRAINT "sales_mdr_range" CHECK ("mdr_bps" BETWEEN 0 AND 2000),
    ADD CONSTRAINT "sales_antifraud_range" CHECK ("antifraud_score" BETWEEN 0 AND 100),
    ADD CONSTRAINT "sales_pix_has_no_card_fields"
        CHECK (("payment_method" = 'PIX') = ("card_brand" IS NULL AND "three_ds_authenticated" IS NULL));

ALTER TABLE "receivables"
    ADD CONSTRAINT "receivables_installment_range" CHECK ("installment_number" BETWEEN 1 AND 12),
    ADD CONSTRAINT "receivables_amounts" CHECK ("gross_amount_cents" > 0 AND "fee_amount_cents" >= 0 AND "net_amount_cents" > 0);

ALTER TABLE "adjustments"
    ADD CONSTRAINT "adjustments_amount_positive" CHECK ("amount_cents" > 0),
    ADD CONSTRAINT "adjustments_contested_by_only_on_contestation"
        CHECK (("type" = 'CONTESTATION') = ("contested_by" IS NOT NULL));
