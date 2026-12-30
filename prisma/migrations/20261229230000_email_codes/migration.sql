-- AlterTable
ALTER TABLE "sessions" ADD COLUMN     "needsCode" BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE "authenticators" (
    "userId" TEXT NOT NULL,
    "secret" TEXT NOT NULL,
    "shownTo" TEXT NOT NULL,
    "confirmedAt" TIMESTAMP(3),
    "lastStep" INTEGER NOT NULL DEFAULT 0,
    "misses" INTEGER NOT NULL DEFAULT 0,
    "waitUntil" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "authenticators_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "backup_codes" (
    "userId" TEXT NOT NULL,
    "hash" TEXT NOT NULL,
    "usedAt" TIMESTAMP(3),

    CONSTRAINT "backup_codes_pkey" PRIMARY KEY ("userId","hash")
);

-- AddForeignKey
ALTER TABLE "authenticators" ADD CONSTRAINT "authenticators_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "backup_codes" ADD CONSTRAINT "backup_codes_userId_fkey" FOREIGN KEY ("userId") REFERENCES "authenticators"("userId") ON DELETE CASCADE ON UPDATE CASCADE;


-- Whoever can sign in with an email link does so again, now with a code. Nothing says how an earlier session began.
DELETE FROM "sessions" s USING "users" u
WHERE u."id" = s."userId" AND u."role" IS DISTINCT FROM 'FELLOW' AND u."role" IS DISTINCT FROM 'STAFF' AND NOT (u."extraRoles" && ARRAY['FELLOW', 'STAFF']::"Role"[]);

-- Everyone else came in with GitHub.
UPDATE "sessions" SET "needsCode" = false;
