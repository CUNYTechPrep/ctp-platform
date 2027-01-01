-- CreateEnum
CREATE TYPE "PublishWay" AS ENUM ('BOARD', 'PICK');

-- AlterTable
ALTER TABLE "board_publishes" ADD COLUMN     "way" "PublishWay" NOT NULL DEFAULT 'BOARD';

