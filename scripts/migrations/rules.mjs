// Rules for changes to prisma/migrations (docs/migrations.md). Pure, so it is
// unit tested; scripts/check-migrations.mjs feeds it git's view of a PR.

const MIGRATION_DIR = /^prisma\/migrations\/([^/]+)\/(.+)$/;
const NAME = /^\d{14}_[a-z0-9_]+$/;

/**
 * @param {{ baseMigrations: string[], changes: { status: string, path: string }[] }} input
 *   baseMigrations: migration folder names on the base branch.
 *   changes: `git diff --name-status` lines between the base and the PR (status A, M, D, R…).
 * @returns {string[]} problems, as sentences. Empty when the PR follows the rules.
 */
export function migrationProblems({ baseMigrations, changes }) {
  const problems = [];
  const applied = new Set(baseMigrations);
  const newest = [...baseMigrations].sort().at(-1) ?? "";
  const added = new Set();

  for (const change of changes) {
    const match = MIGRATION_DIR.exec(change.path);
    if (!match) continue;
    const [, folder, file] = match;
    const kind = change.status[0];
    if (applied.has(folder)) {
      problems.push(
        `${change.path} changes a migration that is already on the base branch (${kind}). ` +
          "Applied migrations are never edited or removed: write a new migration instead.",
      );
      continue;
    }
    if (kind === "A" || kind === "R" || kind === "C") added.add(folder);
    if (file !== "migration.sql") problems.push(`${change.path}: a migration folder holds only migration.sql.`);
  }

  for (const folder of added) {
    if (!NAME.test(folder)) {
      problems.push(`${folder} is not a Prisma migration name (YYYYMMDDHHMMSS_snake_case).`);
    }
    if (folder <= newest) {
      problems.push(
        `${folder} sorts before ${newest}, which is already on the base branch, so it would run out of order. ` +
          "Rebase, delete your migration folder and run pnpm db:migrate again to get a newer timestamp.",
      );
    }
  }
  return problems;
}
