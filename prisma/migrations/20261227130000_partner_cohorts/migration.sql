-- Which cohorts an EPL partner works with, apart from the people who are in one. Partners who were
-- invited into a cohort keep it. Nothing is taken out of cohort_memberships.
CREATE TABLE "partner_cohorts" (
    "userId" TEXT NOT NULL,
    "cohortId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "partner_cohorts_pkey" PRIMARY KEY ("userId","cohortId")
);

CREATE INDEX "partner_cohorts_cohortId_idx" ON "partner_cohorts"("cohortId");

ALTER TABLE "partner_cohorts" ADD CONSTRAINT "partner_cohorts_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "partner_cohorts" ADD CONSTRAINT "partner_cohorts_cohortId_fkey" FOREIGN KEY ("cohortId") REFERENCES "cohorts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

INSERT INTO "partner_cohorts" ("userId", "cohortId", "createdAt")
SELECT m."userId", m."cohortId", m."createdAt"
FROM "cohort_memberships" m JOIN "users" u ON u."id" = m."userId"
WHERE m."role" = 'EPL_PARTNER' AND u."status" <> 'CLOSED' AND (u."role" = 'EPL_PARTNER' OR 'EPL_PARTNER' = ANY(u."extraRoles"));
