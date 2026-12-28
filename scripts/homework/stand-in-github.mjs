// A practice homework repo, on this computer only, to try Resync on /admin/homework with:
//
//   pnpm homework:repo
//
// The repo is a folder, .local/homework-repo, made from the examples the first time. Change a file there and press Resync.
// It answers the few requests of lib/homework/repo/github.ts, and runs the same check as the real repo's GitHub Action.

import { execFile } from "node:child_process";
import { createHash, generateKeyPairSync } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, join, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";

const HERE = fileURLToPath(new URL("../..", import.meta.url));
const REPO = "CUNYTechPrep/practice-homework";
const run = promisify(execFile);

/** Stands for what's in the folder now, like a commit does. */
export function commitOf(folder) {
  const hash = createHash("sha1");
  for (const entry of readdirSync(folder, { withFileTypes: true, recursive: true }).filter((one) => one.isFile()).map((one) => join(one.parentPath, one.name)).sort()) hash.update(`${relative(folder, entry)}\0`).update(readFileSync(entry)).update("\0");
  return hash.digest("hex");
}

/** `check` says whether the homework in the folder is fine. */
export function standInGitHub({ folder, check }) {
  const results = new Map();
  return createServer(async (request, response) => {
    const { pathname } = new URL(request.url, "http://localhost");
    const json = (body, status = 200) => response.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
    const inRepo = pathname.startsWith(`/repos/${REPO}/`) ? pathname.slice(`/repos/${REPO}`.length) : null;
    try {
      if (!request.headers.authorization?.startsWith("Bearer ")) return json({ message: "Requires authentication" }, 401);
      if (pathname === "/app/installations") return json([{ id: 1, account: { login: "CUNYTechPrep" } }]);
      if (pathname === "/app/installations/1/access_tokens" && request.method === "POST") return json({ token: "practice" }, 201);
      if (pathname === "/installation/repositories") return json({ repositories: [{ full_name: REPO, default_branch: "main" }] });
      if (inRepo === "/contents/homework.json") return existsSync(join(folder, "homework.json")) ? response.end(readFileSync(join(folder, "homework.json"))) : json({ message: "Not Found" }, 404);
      const sha = commitOf(folder);
      if (inRepo === "/commits/main") return json({ sha });
      if (inRepo === `/commits/${sha}/check-runs`) {
        if (!results.has(sha)) results.set(sha, await check(folder));
        return json({ check_runs: [{ name: "Check homework", status: "completed", conclusion: results.get(sha) ? "success" : "failure", app: { slug: "github-actions" } }] });
      }
      if (inRepo === `/tarball/${sha}`) {
        const { stdout } = await run("tar", ["-czf", "-", "-C", dirname(folder), relative(dirname(folder), folder)], { encoding: "buffer", maxBuffer: 64 * 1024 * 1024 });
        return response.writeHead(200, { "content-type": "application/x-gzip" }).end(stdout);
      }
      return json({ message: "Not Found" }, 404);
    } catch (error) {
      console.error(error);
      return json({ message: "The practice repo stopped at this one." }, 500);
    }
  });
}

/** The same check as `pnpm homework:import <folder>`. What's wrong shows here, where the Action would say it. */
async function checkHomework(folder) {
  try {
    await run(join(HERE, "node_modules/.bin/tsx"), [join(HERE, "scripts/homework/import.ts"), folder]);
    return true;
  } catch (error) {
    console.log(error.stderr || error.message);
    return false;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = 8798;
  const local = join(HERE, ".local");
  const [folder, keyFile] = [join(local, "homework-repo"), join(local, "practice-homework-app.pem")];
  if (!existsSync(folder)) {
    mkdirSync(local, { recursive: true });
    cpSync(join(HERE, "examples/homework/spring-2027"), folder, { recursive: true });
    writeFileSync(join(folder, "homework.json"), '{ "semester": "spring-2027" }\n');
  }
  // Only for this practice repo, which doesn't look at the signature.
  if (!existsSync(keyFile)) writeFileSync(keyFile, generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs1", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } }).privateKey, { mode: 0o600 });
  standInGitHub({ folder, check: checkHomework }).listen(port, "127.0.0.1", () => {
    console.log(`A practice homework repo is on this computer: ${relative(process.cwd(), folder)}\n\nPut these in .dev.vars, once, and start the site again:\n`);
    console.log(`HOMEWORK_GITHUB_URL=http://localhost:${port}\nHOMEWORK_APP_ID=practice\nHOMEWORK_APP_PRIVATE_KEY="${readFileSync(keyFile, "utf8").trim().replaceAll("\n", "\\n")}"\n`);
    console.log("Then change a file in that folder, and press Resync on /admin/homework as an instructor.");
  });
}
