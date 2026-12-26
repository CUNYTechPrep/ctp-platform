-- What each person on staff may do, in a table of its own. Everyone who is staff now gets the three roles
-- that together have every permission, so this changes nothing for anyone.
CREATE TYPE "StaffRole" AS ENUM ('ADMIN', 'WEB_DEV', 'DATA_SCIENCE', 'PROGRAM', 'COHORT_MANAGER');

CREATE TABLE "staff_access" (
    "userId" TEXT NOT NULL,
    "staffRoles" "StaffRole"[] NOT NULL DEFAULT ARRAY[]::"StaffRole"[],
    "extraPermissions" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "staff_access_pkey" PRIMARY KEY ("userId")
);

ALTER TABLE "staff_access" ADD CONSTRAINT "staff_access_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

INSERT INTO "staff_access" ("userId", "staffRoles", "updatedAt")
SELECT "id", ARRAY['ADMIN', 'WEB_DEV', 'DATA_SCIENCE']::"StaffRole"[], CURRENT_TIMESTAMP
FROM "users" WHERE ("role" = 'STAFF' OR 'STAFF' = ANY("extraRoles")) AND "status" <> 'CLOSED';
