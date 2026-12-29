-- CreateTable
CREATE TABLE "analytics_reports" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "reportDate" TEXT NOT NULL,
    "generatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "payload" TEXT NOT NULL
);

-- CreateIndex
CREATE UNIQUE INDEX "analytics_reports_reportDate_key" ON "analytics_reports"("reportDate");
