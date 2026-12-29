-- CreateTable
CREATE TABLE "team_roles" (
    "teamId" TEXT NOT NULL,
    "sprint" INTEGER NOT NULL,
    "role" TEXT NOT NULL,
    "userId" TEXT NOT NULL,

    CONSTRAINT "team_roles_pkey" PRIMARY KEY ("teamId","sprint","role")
);

-- CreateIndex
CREATE INDEX "team_roles_userId_idx" ON "team_roles"("userId");

-- AddForeignKey
ALTER TABLE "team_roles" ADD CONSTRAINT "team_roles_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "teams"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "team_roles" ADD CONSTRAINT "team_roles_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
