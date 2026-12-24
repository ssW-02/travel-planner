-- 0003: 行程共享（TravelShare）
-- 用法：Cloudflare 控制台 → D1 → travel-planner → Console，把本文件全文粘进去执行。
-- 注意：粘 SQL 内容本身，不是文件名。

CREATE TABLE "TravelShare" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "travelId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'editor',
    "status" TEXT NOT NULL DEFAULT 'pending',
    "invitedById" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "TravelShare_travelId_fkey" FOREIGN KEY ("travelId") REFERENCES "Travel" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "TravelShare_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "TravelShare_travelId_userId_key" ON "TravelShare"("travelId", "userId");

CREATE INDEX "TravelShare_userId_idx" ON "TravelShare"("userId");
