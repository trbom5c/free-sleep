CREATE TABLE "ambient_temps" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "timestamp" INTEGER NOT NULL,
    "amb" REAL,
    "hs" REAL,
    "left" REAL,
    "right" REAL
);
CREATE UNIQUE INDEX "ambient_temps_timestamp_key" ON "ambient_temps"("timestamp");
CREATE INDEX "ambient_temps_timestamp_idx" ON "ambient_temps"("timestamp");
