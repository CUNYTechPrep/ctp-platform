// `pnpm local`: the whole platform on your own computer, or in a GitHub
// Codespace, with made-up people. See docs/local.md.
//
//   pnpm local           start it
//   pnpm local --stop    stop it, from any terminal
//   pnpm local --fresh   start again with a new database

import { spawn } from "node:child_process";
import { existsSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import net from "node:net";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { newestSourceTime, SOURCE_DIRS, SOURCE_FILES } from "../page-gate/freshness.mjs";
import { wranglerChildEnv, wranglerDevArgs, wranglerScript, writeOverrideFile } from "../page-gate/worker.mjs";
import { startPracticeRouter } from "../homework/stand-in-router.mjs";
import { findRun, holdControl, stopRun } from "./control.mjs";
import { APP_PORT, DATABASE_URL, prepareEnv, publicOrigin } from "./env.mjs";
import { openPostgres } from "./postgres.mjs";
import { isPractice, practiceSettings } from "./practice.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const origin = publicOrigin();
const HEALTH = `http://127.0.0.1:${APP_PORT}/api/health?check=db`;

/** A package's command as a file for Node, because Windows can't start `node_modules/.bin` files without a shell. */
function command(name) {
  const path = createRequire(join(root, "package.json")).resolve(`${name}/package.json`);
  const { bin } = JSON.parse(readFileSync(path, "utf8"));
  return join(dirname(path), typeof bin === "string" ? bin : bin[name]);
}

let child = null;

/** Runs one step to its end. It doesn't block, so this run can still answer and be stopped. */
async function step(label, script, args) {
  console.log(`\n${label}`);
  // An unset CLOUDFLARE_ENV is the local build.
  const { CLOUDFLARE_ENV: _, ...rest } = process.env;
  child = spawn(process.execPath, [script, ...args], { cwd: root, stdio: "inherit", env: { ...rest, DATABASE_URL } });
  const worked = await new Promise((resolve) => {
    child.on("error", () => resolve(false));
    child.on("exit", (code) => resolve(code === 0));
  });
  if (!worked) throw new Error(`That step didn't work: ${label}`);
}

/** What the build reads: the source, and what decides how it's built. */
const sourceTime = () => newestSourceTime(root, [...SOURCE_DIRS, "scripts/runner-assets"], [...SOURCE_FILES, "vite.config.ts", "wrangler.jsonc", "tsconfig.json", "package.json", "pnpm-lock.yaml", "prisma/schema.prisma"]);

const WORKER = join(root, "dist", "server", "wrangler.json");
const BUILT = join(root, ".local", "built");
const timeOf = (file) => (existsSync(file) ? statSync(file).mtimeMs : 0);

/** Builds when the source changed, when the last build stopped halfway, or when `pnpm build` made this one. */
async function build() {
  const ours = existsSync(BUILT) && readFileSync(BUILT, "utf8") === String(timeOf(WORKER));
  if (ours && timeOf(WORKER) >= sourceTime()) return;
  await step("Building the platform", command("vite"), ["build"]);
  writeFileSync(BUILT, String(timeOf(WORKER)));
}

const isUp = () => fetch(HEALTH, { signal: AbortSignal.timeout(3_000) }).then(({ status }) => status === 200, () => false);

const inUse = (port) =>
  new Promise((resolve) => {
    const socket = net.connect(port, "127.0.0.1", () => {
      socket.destroy();
      resolve(true);
    });
    socket.on("error", () => resolve(false));
    // On WSL with mirrored networking, a port nobody uses never answers instead of refusing.
    socket.setTimeout(2_000, () => {
      socket.destroy();
      resolve(false);
    });
  });

const ready = () => console.log(`\nThe platform is ready: ${origin}\nSign in at ${origin}/sign-in as one of the made-up people.\nCtrl+C stops it, or pnpm local --stop in another terminal.\n`);

async function main() {
  const fresh = process.argv.includes("--fresh");
  if (process.argv.includes("--stop")) {
    if (!(await findRun())) return console.log("The platform isn't running.");
    await stopRun();
    return console.log("The platform is stopped.");
  }

  let postgres = null;
  let over = false;
  const finish = (code) => {
    if (over) return;
    over = true;
    child?.kill();
    postgres?.stop();
    process.exit(code);
  };
  const control = await holdControl(root, { onStop: () => finish(0) });
  if (!control) {
    const run = await findRun();
    if (run && run.root !== root) throw new Error(`The platform is already running from another folder: ${run.root}\nStop that one first, with pnpm local --stop.`);
    if (run && !run.ready) throw new Error("The platform is already starting. Wait for it where you started it, or stop it with pnpm local --stop.");
    if (!run || fresh) throw new Error("The platform is already running. Stop it with pnpm local --stop, and try again.");
    return ready();
  }
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(signal, () => finish(0));

  try {
    if (await inUse(APP_PORT)) throw new Error(`Another program uses port ${APP_PORT}, which the platform needs. It may be pnpm start, or an earlier run that was cut off. Close it and try again.`);
    const values = prepareEnv(root);
    console.log("Starting Postgres");
    postgres = await openPostgres(root, { fresh });

    await step("Updating the database", command("prisma"), ["migrate", "deploy"]);
    // Only a new database: the seed sets its people and their work back to how they began.
    const kept = join(root, ".local", "practice-router.json");
    if (!postgres.seeded()) {
      // Its keys go with the database that says whose they are.
      rmSync(kept, { force: true });
      await step("Adding made-up people and homework", command("tsx"), ["prisma/seed.ts"]);
      postgres.markSeeded();
    }
    await build();

    if (isPractice(values)) {
      const { port } = await startPracticeRouter({ file: kept });
      Object.assign(values, practiceSettings(port, values.CLASSROOM_ROUTER_MODEL));
      console.log(`\nThe practice router is on http://127.0.0.1:${port}/v1. Its AI is made up.`);
    }
    const overrides = writeOverrideFile(values);
    const codespace = origin.startsWith("https://") ? ["--host", new URL(origin).host, "--upstream-protocol", "https"] : [];
    const args = [...wranglerDevArgs({ port: APP_PORT, envFiles: [join(root, ".dev.vars"), overrides.file] }), "--show-interactive-dev-session=false", ...codespace];
    child = spawn(process.execPath, [wranglerScript(root), ...args], { cwd: root, stdio: "inherit", env: wranglerChildEnv() });
    child.on("exit", (code) => finish(code ?? 1));

    for (let tries = 0; tries < 120 && !over; tries += 1) {
      if (await isUp()) {
        control.ready();
        return ready();
      }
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
