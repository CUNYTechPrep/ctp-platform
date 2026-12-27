-- When a fellow was dropped from a cohort, and by whom. Nothing about them is deleted.
ALTER TABLE "cohort_memberships" ADD COLUMN "droppedAt" TIMESTAMP(3), ADD COLUMN "droppedById" TEXT;
ALTER TABLE "cohort_memberships" ADD CONSTRAINT "cohort_memberships_droppedById_fkey" FOREIGN KEY ("droppedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Keys that a drop paused, so that undoing it resumes those and no others.
ALTER TABLE "router_keys" ADD COLUMN "pausedByDrop" BOOLEAN NOT NULL DEFAULT false;
