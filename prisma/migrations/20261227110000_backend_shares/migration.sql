-- CreateTable
CREATE TABLE "backend_shares" (
    "backend" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "percent" INTEGER,

    CONSTRAINT "backend_shares_pkey" PRIMARY KEY ("backend","day")
);
