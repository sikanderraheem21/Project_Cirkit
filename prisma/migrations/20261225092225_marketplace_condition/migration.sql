-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Listing" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "category" TEXT NOT NULL DEFAULT 'OTHER',
    "condition" TEXT NOT NULL DEFAULT 'WORKS',
    "area" TEXT NOT NULL,
    "latitude" REAL,
    "longitude" REAL,
    "photoFile" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'AVAILABLE',
    "deliveredAt" DATETIME,
    "uploaderId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "deletedAt" DATETIME,
    CONSTRAINT "Listing_uploaderId_fkey" FOREIGN KEY ("uploaderId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Listing" ("area", "category", "createdAt", "deletedAt", "deliveredAt", "description", "id", "latitude", "longitude", "name", "photoFile", "status", "updatedAt", "uploaderId") SELECT "area", "category", "createdAt", "deletedAt", "deliveredAt", "description", "id", "latitude", "longitude", "name", "photoFile", "status", "updatedAt", "uploaderId" FROM "Listing";
DROP TABLE "Listing";
ALTER TABLE "new_Listing" RENAME TO "Listing";
CREATE INDEX "Listing_status_createdAt_idx" ON "Listing"("status", "createdAt");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
