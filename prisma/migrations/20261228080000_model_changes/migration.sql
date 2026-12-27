-- Who is changing which models a person or a team may use, for as long as that takes (lib/ai/model-claim.ts).
CREATE TABLE "model_changes" (
    "owner" TEXT NOT NULL,
    "token" UUID NOT NULL,
    "until" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "model_changes_pkey" PRIMARY KEY ("owner")
);
