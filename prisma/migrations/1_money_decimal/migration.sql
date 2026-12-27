-- Store money as exact cents. Values are rounded to 2 decimals in place; no rows are removed.

-- AlterTable
ALTER TABLE "CostEntry" ALTER COLUMN "vat" SET DATA TYPE DECIMAL(12,2) USING round("vat"::numeric, 2),
ALTER COLUMN "amountExclVat" SET DATA TYPE DECIMAL(12,2) USING round("amountExclVat"::numeric, 2);

-- AlterTable
ALTER TABLE "RevenueEntry" ALTER COLUMN "rate" SET DATA TYPE DECIMAL(12,2) USING round("rate"::numeric, 2),
ALTER COLUMN "revenue" SET DATA TYPE DECIMAL(12,2) USING round("revenue"::numeric, 2),
ALTER COLUMN "taxReservation" SET DATA TYPE DECIMAL(12,2) USING round("taxReservation"::numeric, 2),
ALTER COLUMN "netIncome" SET DATA TYPE DECIMAL(12,2) USING round("netIncome"::numeric, 2);

-- AlterTable
ALTER TABLE "RevenueTarget" ALTER COLUMN "targetValue" SET DATA TYPE DECIMAL(12,2) USING round("targetValue"::numeric, 2);
