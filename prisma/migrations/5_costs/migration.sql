-- AlterTable
ALTER TABLE "CostEntry" ADD COLUMN     "category" TEXT,
ADD COLUMN     "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "supplierId" TEXT,
ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ALTER COLUMN "notionPageId" DROP NOT NULL;

-- CreateTable
CREATE TABLE "Supplier" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "aliases" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "defaultVatSection" TEXT,
    "defaultCategory" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Supplier_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Supplier_userId_idx" ON "Supplier"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "Supplier_userId_name_key" ON "Supplier"("userId", "name");

-- CreateIndex
CREATE INDEX "CostEntry_supplierId_idx" ON "CostEntry"("supplierId");

-- AddForeignKey
ALTER TABLE "CostEntry" ADD CONSTRAINT "CostEntry_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Supplier" ADD CONSTRAINT "Supplier_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Data step: one Supplier per distinct name (known spellings merged, old ones kept as aliases), link the
-- costs, and reduce the VAT labels to '4a' or '5b'. No cost is added or removed and no amount or date
-- changes. It raises (and the whole migration rolls back) on anything unexpected.
DO $$
DECLARE
  -- Whitespace including the invisible kinds that come along with copied text
  ws constant text := '[\s\u00a0\u200b-\u200d\u2060\ufeff]+';
  bad text;
  before_state text;
  after_state text;
BEGIN
  SELECT string_agg(DISTINCT quote_literal("vatSection"), ', ') INTO bad
  FROM "CostEntry"
  WHERE "vatSection" NOT IN (
    '4a', '4a. Leveringen/diensten uit landen buiten de EU.',
    '5b', '5b. Voorbelasting', '5b Voorbelasting'
  );
  IF bad IS NOT NULL THEN
    RAISE EXCEPTION 'costs: unknown VAT labels: %', bad;
  END IF;

  SELECT concat_ws('|', count(*), sum("amountExclVat"), sum("vat"),
                   sum("amountExclVat") FILTER (WHERE "vatSection" LIKE '4a%'),
                   sum("vat") FILTER (WHERE "vatSection" LIKE '4a%'))
    INTO before_state FROM "CostEntry";

  CREATE TEMP TABLE _cost_names ON COMMIT DROP AS
  SELECT c."id", c."userId", c.clean, coalesce(s.supplier, c.clean) AS supplier
  FROM (
    SELECT "id", "userId", btrim(regexp_replace("name", ws, ' ', 'g')) AS clean FROM "CostEntry"
  ) c
  LEFT JOIN (VALUES
    ('anthropic, pbc', 'Anthropic'),
    ('anthropic, pbc (1)', 'Anthropic'),
    ('skool.com inc.', 'Skool'),
    ('skillsource (e-boekhouden.nl)', 'e-Boekhouden')
  ) AS s(spelling, supplier) ON s.spelling = lower(c.clean)
  WHERE c.clean NOT IN ('', 'Unnamed'); -- 'Unnamed' is what the Notion import made of an empty name

  INSERT INTO "Supplier" (
    "id", "userId", "name", "aliases", "defaultVatSection", "defaultCategory", "updatedAt"
  )
  SELECT
    'sup_' || replace(gen_random_uuid()::text, '-', ''),
    n."userId", n.name, n.aliases, d.vat_section, d.category, now()
  FROM (
    SELECT "userId", min(supplier) AS name,
           coalesce(array_agg(DISTINCT clean) FILTER (WHERE lower(clean) <> lower(supplier)), '{}') AS aliases
    FROM _cost_names GROUP BY "userId", lower(supplier)
  ) n
  LEFT JOIN (VALUES
    ('anthropic', '4a', 'software'),
    ('openai', '4a', 'software'),
    ('notion', '4a', 'software'),
    ('transip bv', '5b', 'software'),
    ('skool', '4a', 'learning'),
    ('e-boekhouden', '5b', 'administration'),
    ('rabobank', 'none', 'administration'),
    ('123inkt', '5b', 'office'),
    ('desktronic', '5b', 'office'),
    ('bol.com', '5b', 'hardware'),
    ('belsimpel', '5b', 'hardware'),
    ('coolblue b.v.', '5b', 'hardware'),
    ('ep: mensonides', '5b', 'hardware'),
    ('lenovo', '5b', 'hardware'),
    ('print api (galeri.nl b.v.)', '5b', 'other')
  ) AS d(supplier, vat_section, category) ON d.supplier = lower(n.name);

  UPDATE "CostEntry" e
  SET "supplierId" = s."id", "name" = s."name", "category" = s."defaultCategory"
  FROM _cost_names n
  JOIN "Supplier" s ON s."userId" = n."userId" AND lower(s."name") = lower(n.supplier)
  WHERE e."id" = n."id";

  UPDATE "CostEntry" SET "vatSection" = left("vatSection", 2) WHERE "vatSection" IS NOT NULL;

  IF EXISTS (
    SELECT 1 FROM _cost_names n JOIN "CostEntry" e ON e."id" = n."id" WHERE e."supplierId" IS NULL
  ) THEN
    RAISE EXCEPTION 'costs: some named costs were not linked to a supplier';
  END IF;

  SELECT concat_ws('|', count(*), sum("amountExclVat"), sum("vat"),
                   sum("amountExclVat") FILTER (WHERE "vatSection" = '4a'),
                   sum("vat") FILTER (WHERE "vatSection" = '4a'))
    INTO after_state FROM "CostEntry";
  IF after_state IS DISTINCT FROM before_state THEN
    RAISE EXCEPTION 'costs: totals changed from % to %', before_state, after_state;
  END IF;
END
$$;
