-- CreateTable
CREATE TABLE "promotion_notes" (
    "userId" TEXT NOT NULL,
    "semesterId" TEXT NOT NULL,
    "sprint" INTEGER NOT NULL,
    "track" "Track" NOT NULL,
    "text" TEXT NOT NULL,
    "sentAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "promotion_notes_pkey" PRIMARY KEY ("userId","semesterId","sprint")
);

-- CreateIndex
CREATE INDEX "promotion_notes_semesterId_idx" ON "promotion_notes"("semesterId");

-- AddForeignKey
ALTER TABLE "promotion_notes" ADD CONSTRAINT "promotion_notes_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "promotion_notes" ADD CONSTRAINT "promotion_notes_semesterId_fkey" FOREIGN KEY ("semesterId") REFERENCES "semesters"("id") ON DELETE CASCADE ON UPDATE CASCADE;

