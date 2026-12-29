-- AlterTable
ALTER TABLE "feature_flags" ADD COLUMN     "version" TEXT;

-- CreateTable
CREATE TABLE "flag_tests" (
    "id" TEXT NOT NULL,
    "flagKey" TEXT NOT NULL,
    "versions" JSONB NOT NULL,
    "metric" TEXT NOT NULL,
    "expects" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "stoppedAt" TIMESTAMP(3),
    "picked" TEXT,

    CONSTRAINT "flag_tests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "flag_tests_flagKey_stoppedAt_idx" ON "flag_tests"("flagKey", "stoppedAt");

-- AddForeignKey
ALTER TABLE "flag_tests" ADD CONSTRAINT "flag_tests_flagKey_fkey" FOREIGN KEY ("flagKey") REFERENCES "feature_flags"("key") ON DELETE CASCADE ON UPDATE CASCADE;

-- One open test for each flag.
CREATE UNIQUE INDEX "flag_tests_one_open" ON "flag_tests"("flagKey") WHERE "stoppedAt" IS NULL;

-- For the Data teams (docs/data-teams.md), next to experiment_results. Without what someone expected, because that's their own words.
CREATE VIEW analytics.flag_tests WITH (security_barrier) AS
SELECT
  'flag_' || t.id      AS experiment_key,
  t."flagKey"          AS flag_key,
  t.versions           AS versions,
  t.metric             AS metric,
  t."startedAt"::date  AS started_on,
  t."endsAt"::date     AS ends_on,
  t."stoppedAt"::date  AS stopped_on,
  t.picked             AS picked
FROM public.flag_tests t;

GRANT SELECT ON analytics.flag_tests TO ctp_data_reader;
