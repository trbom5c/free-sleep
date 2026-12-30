CREATE TABLE "bed_temps" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "timestamp" INTEGER NOT NULL,
    "amb" REAL,
    "mcu" REAL,
    "hu" REAL,
    "left_out" REAL,
    "left_cen" REAL,
    "left_in" REAL,
    "right_out" REAL,
    "right_cen" REAL,
    "right_in" REAL
);
CREATE UNIQUE INDEX "bed_temps_timestamp_key" ON "bed_temps"("timestamp");
CREATE INDEX "bed_temps_timestamp_idx" ON "bed_temps"("timestamp");
