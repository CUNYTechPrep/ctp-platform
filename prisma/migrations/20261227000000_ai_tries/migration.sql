-- CreateTable
CREATE TABLE "ai_tries" (
    "userId" TEXT NOT NULL,
    "day" TIMESTAMP(3) NOT NULL,
    "tries" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "ai_tries_pkey" PRIMARY KEY ("userId")
);

-- AddForeignKey
ALTER TABLE "ai_tries" ADD CONSTRAINT "ai_tries_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
