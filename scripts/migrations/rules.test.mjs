import { describe, expect, it } from "vitest";
import { migrationProblems } from "./rules.mjs";

const baseMigrations = ["20261219183519_init", "20261221180000_analytics_views"];

describe("migrationProblems", () => {
  it("accepts a new migration with a newer timestamp", () => {
    expect(
      migrationProblems({
        baseMigrations,
        changes: [{ status: "A", path: "prisma/migrations/20270105120000_rsvps/migration.sql" }],
      }),
    ).toEqual([]);
  });

  it("ignores changes outside migration folders", () => {
    expect(migrationProblems({ baseMigrations, changes: [{ status: "M", path: "prisma/migrations/migration_lock.toml" }] })).toEqual([]);
  });

  it.each(["M", "D", "R100"])("refuses %s on an applied migration", (status) => {
    const problems = migrationProblems({
      baseMigrations,
      changes: [{ status, path: "prisma/migrations/20261219183519_init/migration.sql" }],
    });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/already on the base branch/);
  });

  it("refuses a migration that would run out of order", () => {
    const problems = migrationProblems({
      baseMigrations,
      changes: [{ status: "A", path: "prisma/migrations/20261220000000_late/migration.sql" }],
    });
    expect(problems[0]).toMatch(/sorts before 20261221180000_analytics_views/);
  });

  it("refuses extra files and badly named folders", () => {
    const problems = migrationProblems({
      baseMigrations,
      changes: [
        { status: "A", path: "prisma/migrations/20270105120000_rsvps/notes.md" },
        { status: "A", path: "prisma/migrations/rsvps/migration.sql" },
      ],
    });
    expect(problems).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/holds only migration.sql/),
        expect.stringMatching(/is not a Prisma migration name/),
      ]),
    );
  });
});
