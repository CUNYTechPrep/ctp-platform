// The Postgres that comes with the platform (the embedded-postgres package), so
// nothing has to be installed. Its data is in .local/postgres.
//
// pg_ctl starts it, and not the package's own code, because on Windows pg_ctl
// also works in a terminal that runs as administrator.

import { spawnSync } from "node:child_process";
import { appendFileSync, chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { arch, platform } from "node:os";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import pg from "pg";

import { DATABASE_PORT, DATABASE_URL } from "./env.mjs";

/** The folder with initdb and pg_ctl for this computer. */
async function findBinaries(root) {
  const name = `@embedded-postgres/${platform() === "win32" ? "windows" : platform()}-${arch()}`;
  let folder;
  try {
    const outer = createRequire(join(root, "package.json")).resolve("embedded-postgres");
    folder = join(dirname(createRequire(outer).resolve(name)), "..");
  } catch {
    throw new Error(`There's no built-in Postgres for this computer (${name}). Run pnpm install and try again, or install Postgres 16 yourself: docs/data-model.md.`);
  }
  if (platform() !== "win32") {
    // pnpm doesn't run the package's install script, which does these two things.
    const { hydrateSymlinks } = await import(pathToFileURL(join(folder, "scripts", "hydrate-symlinks.js")).href);
    await hydrateSymlinks();
    for (const file of ["initdb", "pg_ctl", "postgres"]) chmodSync(join(folder, "native", "bin", file), 0o755);
  }
  return join(folder, "native", "bin");
}

export async function openPostgres(root, { fresh = false } = {}) {
  const bin = await findBinaries(root);
  const home = join(root, ".local");
  const [data, done, seeded, log] = [join(home, "postgres"), join(home, "postgres-ready"), join(home, "postgres-seeded"), join(home, "postgres.log")];
  const pgCtl = (...args) => spawnSync(join(bin, "pg_ctl"), [...args, "-D", data], { stdio: "ignore", windowsHide: true }).status === 0;
  const isUp = () => existsSync(data) && pgCtl("status");
  const stop = () => isUp() && pgCtl("stop", "-m", "fast", "-w");

  mkdirSync(home, { recursive: true });
  // Without the note that it's done, an earlier try stopped halfway.
  if (fresh || !existsSync(done)) {
    stop();
    for (const note of [done, seeded]) rmSync(note, { force: true });
    rmSync(data, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    const password = join(home, "postgres-password");
    writeFileSync(password, "ctp\n", { mode: 0o600 });
    const made = spawnSync(join(bin, "initdb"), ["-D", data, "-U", "ctp", `--pwfile=${password}`, "--auth=scram-sha-256", "--encoding=UTF8", "--locale=C"], { encoding: "utf8", windowsHide: true });
    rmSync(password, { force: true });
    if (made.status !== 0) throw new Error(`Postgres couldn't be set up. ${made.error?.message ?? made.stderr}`);
    // Only this computer can reach it.
    appendFileSync(join(data, "postgresql.conf"), `\nport = ${DATABASE_PORT}\nlisten_addresses = '127.0.0.1'\nunix_socket_directories = ''\n`);
    writeFileSync(done, "");
  }

  if (!isUp()) {
    rmSync(log, { force: true });
    if (!pgCtl("start", "-w", "-t", "60", "-l", log)) {
      throw new Error(`Postgres didn't start. If something else uses port ${DATABASE_PORT}, close it and try again.\n${existsSync(log) ? readFileSync(log, "utf8").split("\n").slice(-15).join("\n") : ""}`);
    }
  }

  const client = new pg.Client({ connectionString: DATABASE_URL.replace(/\/ctp_dev$/, "/postgres") });
  try {
    await client.connect();
    const { rowCount } = await client.query("select 1 from pg_database where datname = 'ctp_dev'");
    if (!rowCount) await client.query("create database ctp_dev");
  } catch (error) {
    stop();
    throw error;
  } finally {
    await client.end().catch(() => {});
  }
  return { stop, seeded: () => existsSync(seeded), markSeeded: () => writeFileSync(seeded, "") };
}
