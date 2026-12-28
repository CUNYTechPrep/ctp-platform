-- AlterTable
ALTER TABLE "feature_flags" ADD COLUMN     "setWhileLocked" BOOLEAN NOT NULL DEFAULT false;
