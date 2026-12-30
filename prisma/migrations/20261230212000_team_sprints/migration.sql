-- CreateTable
CREATE TABLE "team_sprints" (
    "teamId" TEXT NOT NULL,
    "sprint" INTEGER NOT NULL,
    "goal" TEXT NOT NULL DEFAULT '',
    "away" TEXT NOT NULL DEFAULT '',
    "waitsOn" TEXT NOT NULL DEFAULT '',
    "plannedById" TEXT,
    "plannedAt" TIMESTAMP(3),
    "wentWell" TEXT NOT NULL DEFAULT '',
    "change" TEXT NOT NULL DEFAULT '',
    "tryNext" TEXT NOT NULL DEFAULT '',
    "retroById" TEXT,
    "retroAt" TIMESTAMP(3),
    "closedById" TEXT,
    "closedAt" TIMESTAMP(3),
    "featuresAll" INTEGER,
    "featuresDone" INTEGER,
    "featuresLeft" INTEGER[],

    CONSTRAINT "team_sprints_pkey" PRIMARY KEY ("teamId","sprint")
);

-- CreateIndex
CREATE INDEX "team_sprints_plannedById_idx" ON "team_sprints"("plannedById");

-- CreateIndex
CREATE INDEX "team_sprints_retroById_idx" ON "team_sprints"("retroById");

-- CreateIndex
CREATE INDEX "team_sprints_closedById_idx" ON "team_sprints"("closedById");

-- AddForeignKey
ALTER TABLE "team_sprints" ADD CONSTRAINT "team_sprints_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "teams"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "team_sprints" ADD CONSTRAINT "team_sprints_plannedById_fkey" FOREIGN KEY ("plannedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "team_sprints" ADD CONSTRAINT "team_sprints_retroById_fkey" FOREIGN KEY ("retroById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "team_sprints" ADD CONSTRAINT "team_sprints_closedById_fkey" FOREIGN KEY ("closedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

