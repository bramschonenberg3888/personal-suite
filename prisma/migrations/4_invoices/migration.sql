-- AlterTable
ALTER TABLE "RevenueEntry" ADD COLUMN     "invoiceId" TEXT;

-- CreateTable
CREATE TABLE "Invoice" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "number" TEXT,
    "issueDate" TIMESTAMP(3),
    "dueDate" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'draft',
    "paidAt" TIMESTAMP(3),
    "vatRate" DECIMAL(5,4) NOT NULL DEFAULT 0.21,
    "amountExclVat" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "vatAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "amountInclVat" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "taxReservation" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Invoice_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Invoice_userId_idx" ON "Invoice"("userId");

-- CreateIndex
CREATE INDEX "Invoice_userId_status_idx" ON "Invoice"("userId", "status");

-- CreateIndex
CREATE INDEX "Invoice_clientId_idx" ON "Invoice"("clientId");

-- CreateIndex
CREATE UNIQUE INDEX "Invoice_userId_number_key" ON "Invoice"("userId", "number");

-- CreateIndex
CREATE INDEX "RevenueEntry_invoiceId_idx" ON "RevenueEntry"("invoiceId");

-- AddForeignKey
ALTER TABLE "RevenueEntry" ADD CONSTRAINT "RevenueEntry_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Guards Prisma cannot express
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_status_check" CHECK ("status" IN ('draft', 'sent', 'paid', 'void'));
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_number_required_check" CHECK ("status" = 'draft' OR "number" IS NOT NULL);

-- Data step: one Invoice per distinct (userId, trimmed invoiceNumber), then link the entries.
-- One statement, so it is atomic; it raises (and the whole migration rolls back) on anything unexpected.
DO $$
DECLARE
  bad text;
  expected_invoices int;
  actual_invoices int;
  unlinked int;
  revenue_before numeric;
  revenue_after numeric;
  reserve_before numeric;
  reserve_after numeric;
BEGIN
  CREATE TEMP TABLE _src ON COMMIT DROP AS
  SELECT "id", "userId", "clientId", "revenue", "taxReservation", "invoiceDate", "invoiceStatus",
         btrim("invoiceNumber", E' \t\r\n') AS number
  FROM "RevenueEntry"
  WHERE nullif(btrim("invoiceNumber", E' \t\r\n'), '') IS NOT NULL;

  SELECT string_agg(DISTINCT coalesce("invoiceStatus", '<null>'), ', ') INTO bad
  FROM _src WHERE coalesce("invoiceStatus", '') NOT IN ('Betaald', 'Gefactureerd');
  IF bad IS NOT NULL THEN
    RAISE EXCEPTION 'Unmapped invoiceStatus on numbered entries: %', bad;
  END IF;

  IF EXISTS (SELECT 1 FROM _src WHERE "clientId" IS NULL) THEN
    RAISE EXCEPTION 'Numbered entries without a client exist; link them to a client first';
  END IF;

  SELECT count(*) INTO expected_invoices FROM (SELECT DISTINCT "userId", number FROM _src) d;
  SELECT coalesce(sum("revenue"), 0), coalesce(sum("taxReservation"), 0) INTO revenue_before, reserve_before FROM _src;

  -- An invoice that spans several clients gets the one with the most revenue; entries keep their own.
  CREATE TEMP TABLE _main_client ON COMMIT DROP AS
  SELECT DISTINCT ON ("userId", number) "userId", number, "clientId"
  FROM (
    SELECT "userId", number, "clientId", sum(coalesce("revenue", 0)) AS rev
    FROM _src GROUP BY "userId", number, "clientId"
  ) per_client
  ORDER BY "userId", number, rev DESC, "clientId";

  INSERT INTO "Invoice" (
    "id", "userId", "clientId", "number", "issueDate", "status", "vatRate",
    "amountExclVat", "vatAmount", "amountInclVat", "taxReservation", "createdAt", "updatedAt"
  )
  SELECT
    'inv_' || replace(gen_random_uuid()::text, '-', ''),
    g."userId", m."clientId", g.number, g.issue_date,
    CASE WHEN g.all_paid THEN 'paid' ELSE 'sent' END,
    0.21,
    g.revenue, round(g.revenue * 0.21, 2), g.revenue + round(g.revenue * 0.21, 2), g.reserve,
    now(), now()
  FROM (
    SELECT "userId", number,
           min("invoiceDate") AS issue_date,
           bool_and("invoiceStatus" = 'Betaald') AS all_paid,
           coalesce(sum("revenue"), 0) AS revenue,
           coalesce(sum("taxReservation"), 0) AS reserve
    FROM _src GROUP BY "userId", number
  ) g
  JOIN _main_client m ON m."userId" = g."userId" AND m.number = g.number;

  UPDATE "RevenueEntry" e
  SET "invoiceId" = i."id"
  FROM _src s
  JOIN "Invoice" i ON i."userId" = s."userId" AND i."number" = s.number
  WHERE e."id" = s."id";

  SELECT count(*) INTO actual_invoices FROM "Invoice";
  SELECT count(*) INTO unlinked FROM _src s
    JOIN "RevenueEntry" e ON e."id" = s."id" WHERE e."invoiceId" IS NULL;
  SELECT coalesce(sum("amountExclVat"), 0), coalesce(sum("taxReservation"), 0)
    INTO revenue_after, reserve_after FROM "Invoice";

  IF actual_invoices <> expected_invoices THEN
    RAISE EXCEPTION 'Invoice count % does not match distinct numbers %', actual_invoices, expected_invoices;
  END IF;
  IF unlinked <> 0 THEN
    RAISE EXCEPTION '% numbered entries were not linked to an invoice', unlinked;
  END IF;
  IF revenue_after <> revenue_before OR reserve_after <> reserve_before THEN
    RAISE EXCEPTION 'Totals differ: revenue % vs %, reserve % vs %',
      revenue_before, revenue_after, reserve_before, reserve_after;
  END IF;

  RAISE NOTICE 'Created % invoices from % numbered entries', actual_invoices, (SELECT count(*) FROM _src);
END
$$;
