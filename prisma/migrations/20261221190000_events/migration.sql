-- CreateTable
CREATE TABLE "events" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "module" TEXT NOT NULL,
    "actorId" TEXT,
    "subjectType" TEXT,
    "subjectId" TEXT,
    "properties" JSONB NOT NULL DEFAULT '{}',
    "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "events_name_occurredAt_idx" ON "events"("name", "occurredAt");

-- CreateIndex
CREATE INDEX "events_module_occurredAt_idx" ON "events"("module", "occurredAt");

-- CreateIndex
CREATE INDEX "events_actorId_idx" ON "events"("actorId");

-- CreateIndex
CREATE INDEX "events_subjectType_subjectId_idx" ON "events"("subjectType", "subjectId");

-- CreateIndex
CREATE INDEX "events_occurredAt_idx" ON "events"("occurredAt");

-- AddForeignKey
ALTER TABLE "events" ADD CONSTRAINT "events_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Append-only: name format is enforced by the app (lib/events/names.ts) and here as a backstop.
ALTER TABLE "events" ADD CONSTRAINT "events_name_format"
  CHECK ("name" ~ '^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$' AND split_part("name", '.', 1) = "module");
ALTER TABLE "events" ADD CONSTRAINT "events_properties_object" CHECK (jsonb_typeof("properties") = 'object');

-- Masked view for the Data teams (docs/data-teams.md). The actor appears only as person_id.
-- Properties are checked for personal keys when written (lib/events/record.ts).
CREATE VIEW analytics.events WITH (security_barrier) AS
SELECT
  e.id             AS event_id,
  e.name           AS event_name,
  e.module         AS module,
  e."actorId"      AS person_id,
  e."subjectType"  AS subject_type,
  e."subjectId"    AS subject_id,
  e.properties     AS properties,
  e."occurredAt"   AS occurred_at
FROM public.events e;
