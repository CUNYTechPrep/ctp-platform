-- CreateEnum
CREATE TYPE "ExperimentUnit" AS ENUM ('PERSON', 'VISITOR');

-- CreateTable
CREATE TABLE "feature_flags" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "rolloutPercent" INTEGER NOT NULL DEFAULT 100,
    "roles" "Role"[] DEFAULT ARRAY[]::"Role"[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "feature_flags_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "experiment_assignments" (
    "id" TEXT NOT NULL,
    "experimentKey" TEXT NOT NULL,
    "unitType" "ExperimentUnit" NOT NULL,
    "unitId" TEXT NOT NULL,
    "variant" TEXT NOT NULL,
    "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "firstExposedAt" TIMESTAMP(3),

    CONSTRAINT "experiment_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "feature_flags_key_key" ON "feature_flags"("key");

-- CreateIndex
CREATE INDEX "experiment_assignments_experimentKey_variant_idx" ON "experiment_assignments"("experimentKey", "variant");

-- CreateIndex
CREATE UNIQUE INDEX "experiment_assignments_experimentKey_unitId_key" ON "experiment_assignments"("experimentKey", "unitId");

ALTER TABLE "feature_flags" ADD CONSTRAINT "feature_flags_key_format" CHECK ("key" ~ '^[a-z][a-z0-9_]*$');
ALTER TABLE "feature_flags" ADD CONSTRAINT "feature_flags_rollout_range" CHECK ("rolloutPercent" BETWEEN 0 AND 100);
ALTER TABLE "experiment_assignments" ADD CONSTRAINT "experiment_assignments_key_format" CHECK ("experimentKey" ~ '^[a-z][a-z0-9_]*$');

-- Masked views for the Data teams (docs/data-teams.md). A PERSON unit_id is the
-- person's opaque user id; a VISITOR unit_id is a random cookie id.
CREATE VIEW analytics.experiment_assignments WITH (security_barrier) AS
SELECT
  a."experimentKey"   AS experiment_key,
  a."unitType"        AS unit_type,
  a."unitId"          AS unit_id,
  a.variant           AS variant,
  a."assignedAt"      AS assigned_at,
  a."firstExposedAt"  AS first_exposed_at
FROM public.experiment_assignments a;

CREATE VIEW analytics.feature_flags WITH (security_barrier) AS
SELECT
  f.key                AS flag_key,
  f.enabled            AS enabled,
  f."rolloutPercent"   AS rollout_percent,
  f.roles              AS roles,
  f."updatedAt"        AS updated_at
FROM public.feature_flags f;
