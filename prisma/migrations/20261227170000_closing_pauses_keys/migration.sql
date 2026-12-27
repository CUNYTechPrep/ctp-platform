-- AlterTable
ALTER TABLE "router_keys" ADD COLUMN     "pausedByCohortId" TEXT;

-- CreateIndex
CREATE INDEX "router_keys_pausedByCohortId_idx" ON "router_keys"("pausedByCohortId");

-- AddForeignKey
ALTER TABLE "router_keys" ADD CONSTRAINT "router_keys_pausedByCohortId_fkey" FOREIGN KEY ("pausedByCohortId") REFERENCES "cohorts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

