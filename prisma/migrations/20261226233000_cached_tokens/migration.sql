-- The parts of tokensIn that Claude read from its cache and put there, as its answer reported them.
-- Null when it didn't say, as for every reply from before this.
ALTER TABLE "hints" ADD COLUMN "tokensCached" INTEGER, ADD COLUMN "tokensStored" INTEGER;
ALTER TABLE "chat_messages" ADD COLUMN "tokensCached" INTEGER, ADD COLUMN "tokensStored" INTEGER;
ALTER TABLE "log_reads" ADD COLUMN "tokensCached" INTEGER, ADD COLUMN "tokensStored" INTEGER;
ALTER TABLE "drawing_asks" ADD COLUMN "tokensCached" INTEGER, ADD COLUMN "tokensStored" INTEGER;
