-- AlterTable
ALTER TABLE "RevenueEntry" ADD COLUMN     "clientId" TEXT,
ADD COLUMN     "serviceId" TEXT,
ALTER COLUMN "notionPageId" DROP NOT NULL;

-- CreateTable
CREATE TABLE "Client" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "clientType" TEXT,
    "defaultRate" DECIMAL(12,2),
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Client_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Service" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "rate" DECIMAL(12,2),
    "simplicateProjectId" TEXT,
    "simplicateServiceId" TEXT,
    "simplicateHourTypeId" TEXT,
    "billableDefault" BOOLEAN NOT NULL DEFAULT true,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Service_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Client_userId_idx" ON "Client"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "Client_userId_name_key" ON "Client"("userId", "name");

-- CreateIndex
CREATE INDEX "Service_userId_idx" ON "Service"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "Service_clientId_name_key" ON "Service"("clientId", "name");

-- CreateIndex
CREATE INDEX "RevenueEntry_clientId_idx" ON "RevenueEntry"("clientId");

-- CreateIndex
CREATE INDEX "RevenueEntry_serviceId_idx" ON "RevenueEntry"("serviceId");

-- AddForeignKey
ALTER TABLE "RevenueEntry" ADD CONSTRAINT "RevenueEntry_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RevenueEntry" ADD CONSTRAINT "RevenueEntry_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "Service"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Client" ADD CONSTRAINT "Client_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Service" ADD CONSTRAINT "Service_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Service" ADD CONSTRAINT "Service_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Data step: one Client per distinct client name, one default "Algemeen" Service per client
-- (copying the Simplicate project and service from SimplicateMapping), then link the existing entries by name.
-- No RevenueEntry rows are added, changed (except clientId/serviceId) or removed.
INSERT INTO "Client" ("id", "userId", "name", "clientType", "defaultRate", "updatedAt")
SELECT
    gen_random_uuid()::text,
    e."userId",
    e."client",
    mode() WITHIN GROUP (ORDER BY e."clientType"),
    (array_agg(e."rate" ORDER BY e."startTime" DESC) FILTER (WHERE e."type" = 'Uren' AND e."rate" IS NOT NULL))[1],
    CURRENT_TIMESTAMP
FROM "RevenueEntry" e
WHERE e."client" IS NOT NULL AND btrim(e."client") <> ''
GROUP BY e."userId", e."client";

INSERT INTO "Service" ("id", "userId", "clientId", "name", "simplicateProjectId", "simplicateServiceId", "updatedAt")
SELECT
    gen_random_uuid()::text,
    c."userId",
    c."id",
    'Algemeen',
    m."simplicateId",
    m."simplicateServiceId",
    CURRENT_TIMESTAMP
FROM "Client" c
LEFT JOIN "SimplicateMapping" m
    ON m."userId" = c."userId" AND m."notionValue" = c."name" AND m."mappingType" = 'project';

UPDATE "RevenueEntry" e
SET "clientId" = c."id", "serviceId" = s."id"
FROM "Client" c
JOIN "Service" s ON s."clientId" = c."id" AND s."name" = 'Algemeen'
WHERE e."userId" = c."userId" AND e."client" = c."name";

-- Abort (and roll back) if any named entry stayed unlinked
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM "RevenueEntry"
        WHERE "client" IS NOT NULL AND btrim("client") <> '' AND ("clientId" IS NULL OR "serviceId" IS NULL)
    ) THEN
        RAISE EXCEPTION 'hours_entry: some entries with a client name were not linked';
    END IF;
END $$;
