// `pnpm local`: the whole platform on your own computer, or in a GitHub
// Codespace, with made-up people. See docs/local.md.
//
//   pnpm local           start it
//   pnpm local --fresh   start again with an empty database

import { spawn, spawnSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { newestSourceTime } from "../page-gate/freshness.mjs";
import { wranglerChildEnv, wranglerDevArgs, wranglerScript, writeOverrideFile } from "../page-gate/worker.mjs";
import { APP_PORT, DATABASE_URL, prepareEnv, publicOrigin } from "./env.mjs";
import { openPostgres } from "./postgres.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const origin = publicOrigin();
const HEALTH = `http://127.0.0.1:${APP_PORT}/api/health?check=db`;

/** A package's command as a file for Node, because Windows can't start `node_modules/.bin` files without a shell. */
function command(name) {
  const path = createRequire(join(root, "package.json")).resolve(`${name}/package.json`);
  const { bin } = JSON.parse(readFileSync(path, "utf8"));
  return join(dirname(path), typeof bin === "string" ? bin : bin[name]);
}

function step(label, script, args, env = {}) {
  console.log(`\n${label}`);
  // An unset CLOUDFLARE_ENV is the local build.
  const { CLOUDFLARE_ENV: _, ...rest } = process.env;
  const { status } = spawnSync(process.execPath, [script, ...args], { cwd: root, stdio: "inherit", env: { ...rest, DATABASE_URL, ...env } });
  if (status !== 0) throw new Error(`That step didn't work: ${label}`);
}

const isUp = () => fetch(HEALTH, { signal: AbortSignal.timeout(3_000) }).then(({ status }) => status === 200, () => false);

const ready = () => console.log(`\nThe platform is ready: ${origin}\nSign in at ${origin}/sign-in as one of the made-up people.\nCtrl+C stops it.\n`);

async function main() {
  const fresh = process.argv.includes("--fresh");
  if (await isUp()) {
    if (fresh) throw new Error("The platform is already running. Stop it with Ctrl+C where you started it, and try again.");
    return ready();
  }

  const values = prepareEnv(root);
  console.log("Starting Postgres");
  const postgres = await openPostgres(root, { fresh });

  let worker = null;
  let over = false;
  const finish = (code) => {
    if (over) return;
    over = true;
    worker?.kill();
    postgres.stop();
    process.exit(code);
  };
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(signal, () => finish(0));

  try {
    step("Updating the database", command("prisma"), ["migrate", "deploy"]);
    // This database is only on this computer, so a real person in it is whoever signed in here.
    step("Adding made-up people and homework", command("tsx"), ["prisma/seed.ts"], { SEED_ALLOW_REAL_USERS: "1" });
    const built = join(root, "dist", "server", "wrangler.json");
    if (!existsSync(built) || statSync(built).mtimeMs < newestSourceTime(root)) step("Building the platform", command("vite"), ["build"]);

    const overrides = writeOverrideFile(values);
    const codespace = origin.startsWith("https://") ? ["--host", new URL(origin).host, "--upstream-protocol", "https"] : [];
    const args = [...wranglerDevArgs({ port: APP_PORT, envFiles: [join(root, ".dev.vars"), overrides.file] }), "--show-interactive-dev-session=false", ...codespace];
    worker = spawn(process.execPath, [wranglerScript(root), ...args], { cwd: root, stdio: "inherit", env: wranglerChildEnv() });
    worker.on("exit", (code) => finish(code ?? 1));

    for (let tries = 0; tries < 120 && !over; tries += 1) {
      if (await isUp()) return ready();
      await new Promise((done) => setTimeout(done, 500));
    }
    throw new Error("The platform didn't answer after a minute.");
  } catch (error) {
    console.error(`\n${error.message}`);
    finish(1);
  }
}

main().catch((error) => {
  console.error(`\n${error.message}`);
  process.exit(1);
});
