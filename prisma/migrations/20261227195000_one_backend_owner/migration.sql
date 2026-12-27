-- A backend's owner is CTP, one person on staff or one EPL partner. Everyone who's an owner now is a partner.
-- A backend with several owners keeps all of them until staff pick one, so there's no unique index yet.
CREATE TYPE "BackendOwnerKind" AS ENUM ('STAFF', 'PARTNER');
ALTER TABLE "backend_owners" ADD COLUMN "kind" "BackendOwnerKind" NOT NULL DEFAULT 'PARTNER';
