-- Which models a person or a team may use. Without a row it's the standard ones (lib/ai/models.ts).
CREATE TABLE "model_grants" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "userId" TEXT,
    "teamId" TEXT,
    "models" TEXT[] NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "model_grants_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "model_grants_userId_key" ON "model_grants"("userId");
CREATE UNIQUE INDEX "model_grants_teamId_key" ON "model_grants"("teamId");

ALTER TABLE "model_grants" ADD CONSTRAINT "model_grants_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "model_grants" ADD CONSTRAINT "model_grants_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "teams"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "model_grants" ADD CONSTRAINT "model_grants_one_owner" CHECK (num_nonnulls("userId", "teamId") = 1);
