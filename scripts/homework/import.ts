// Checks a folder of homework problems, and sends it to the platform when asked:
//
//   pnpm homework:import ../web-dev-homework-spring-2027                      only checks
//   HOMEWORK_IMPORT_URL=https://... HOMEWORK_IMPORT_TOKEN=... \
//     pnpm homework:import ../web-dev-homework-spring-2027 --send            saves drafts
//
// A repo for one semester says which one in homework.json at its top (docs/homework.md).
// Folders without a problem.md are skipped, so a half-written week can wait.
// Solutions run against the tests here, because the platform never runs code. Then they go along, for TAs and instructors only.

import { createHash } from "node:crypto";
import { resolve } from "node:path";

import { parseProblems } from "../../lib/homework/problem-files";
import { checkSolutions } from "./check-solutions";
import { readProblemFolders } from "./read-folder";

function stop(errors: Record<string, string[]>): never {
  for (const [folder, lines] of Object.entries(errors)) {
    console.error(`\n${folder}`);
    for (const line of lines) console.error(`  - ${line}`);
  }
  console.error("\nNothing was sent.");
  process.exit(1);
}

const args = process.argv.slice(2);
const root = args.find((arg) => !arg.startsWith("--"));
if (!root) stop({ "homework:import": ["Say which folder to read, for example examples/homework."] });

let folders: ReturnType<typeof readProblemFolders>;
try {
  folders = readProblemFolders(resolve(root));
} catch (error) {
  stop({ [root]: [(error as Error).message] });
}
if (folders.length === 0) stop({ [root]: ["No folder here has a problem.md."] });
const parsed = parseProblems(folders);
if (!parsed.ok) stop(parsed.errors);
const failed = await checkSolutions(parsed.problems.map((problem, index) => ({ problem, disk: folders[index]! })));
if (Object.keys(failed).length > 0) stop(failed);
console.log(`${folders.length} problems are fine: ${parsed.problems.map(({ week, slug }) => `week ${week} ${slug}`).join(", ")}.`);
// What a fellow downloads has to be this same file.
for (const { folder, starterZip } of folders) if (starterZip) console.log(`${folder}/starter.zip: SHA-256 ${createHash("sha256").update(starterZip).digest("hex")}`);

if (args.includes("--send")) {
  const { HOMEWORK_IMPORT_URL: url, HOMEWORK_IMPORT_TOKEN: token } = process.env;
  if (!url || !token) stop({ "--send": ["Set HOMEWORK_IMPORT_URL (the platform's address) and HOMEWORK_IMPORT_TOKEN."] });
  const target = new URL("/api/admin/homework/import", url);
  // The token, the hints and the solutions would cross the network for anyone to read.
  if (target.protocol !== "https:" && !["localhost", "127.0.0.1", "[::1]"].includes(target.hostname)) stop({ [url]: ["Use an https:// address."] });
  const response = await fetch(target, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify({ problems: folders.map(({ folder, files, starterZip }) => ({ folder, files, ...(starterZip && { starterZip: Buffer.from(starterZip).toString("base64") }) })) }),
  });
  const body = (await response.json().catch(() => ({}))) as { message?: string; errors?: Record<string, string[]>; problems?: { slug: string; week: number; version: number; change: string }[] };
  if (!response.ok) stop(body.errors ?? { [url]: [body.message ?? `The platform answered ${response.status}.`] });
  for (const { slug, week, version, change } of body.problems ?? []) console.log(`week ${week} ${slug}: ${change}, version ${version}`);
  console.log("New versions are drafts. They go out when each section's class starts, unless an instructor picks another time. Where that class already started, press Publish now.");
}
