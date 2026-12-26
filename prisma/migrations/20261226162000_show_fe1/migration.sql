-- Fellows can show FE1 on their profile too. It has a row only while it's shown.
ALTER TABLE "badges" DROP CONSTRAINT "badges_level_check";
ALTER TABLE "badges" ADD CONSTRAINT "badges_level_check" CHECK (CASE WHEN "kind" = 'LEVEL' THEN "level" IS NOT NULL AND "level" BETWEEN 1 AND 4 AND ("level" > 1 OR "shown") ELSE "level" IS NULL END);
