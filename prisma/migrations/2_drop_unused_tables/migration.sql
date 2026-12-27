-- DropForeignKey
ALTER TABLE "Account" DROP CONSTRAINT "Account_userId_fkey";

-- DropForeignKey
ALTER TABLE "ComparisonGroup" DROP CONSTRAINT "ComparisonGroup_userId_fkey";

-- DropForeignKey
ALTER TABLE "PortfolioItem" DROP CONSTRAINT "PortfolioItem_userId_fkey";

-- DropForeignKey
ALTER TABLE "PriceHistory" DROP CONSTRAINT "PriceHistory_productId_fkey";

-- DropForeignKey
ALTER TABLE "Product" DROP CONSTRAINT "Product_supermarketId_fkey";

-- DropForeignKey
ALTER TABLE "Session" DROP CONSTRAINT "Session_userId_fkey";

-- DropForeignKey
ALTER TABLE "TrackedProduct" DROP CONSTRAINT "TrackedProduct_comparisonGroupId_fkey";

-- DropForeignKey
ALTER TABLE "TrackedProduct" DROP CONSTRAINT "TrackedProduct_productId_fkey";

-- DropForeignKey
ALTER TABLE "TrackedProduct" DROP CONSTRAINT "TrackedProduct_userId_fkey";

-- DropForeignKey
ALTER TABLE "UserSupermarket" DROP CONSTRAINT "UserSupermarket_userId_fkey";

-- DropTable
DROP TABLE "Account";

-- DropTable
DROP TABLE "ComparisonGroup";

-- DropTable
DROP TABLE "PortfolioItem";

-- DropTable
DROP TABLE "PriceHistory";

-- DropTable
DROP TABLE "Product";

-- DropTable
DROP TABLE "Session";

-- DropTable
DROP TABLE "Supermarket";

-- DropTable
DROP TABLE "TrackedProduct";

-- DropTable
DROP TABLE "UserSupermarket";

-- DropTable
DROP TABLE "VerificationToken";
