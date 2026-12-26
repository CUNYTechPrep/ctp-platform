-- The part of tokensIn that Claude read from its cache, as its answer reported it.
ALTER TABLE "hints" ADD COLUMN "tokensCached" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "chat_messages" ADD COLUMN "tokensCached" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "log_reads" ADD COLUMN "tokensCached" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "drawing_asks" ADD COLUMN "tokensCached" INTEGER NOT NULL DEFAULT 0;
