// Runs the built Worker the same way `pnpm start` does (wrangler dev on
// dist/server/wrangler.json), on a free port. The wrangler process starts its
// own runtime (workerd), so it is started in its own process group and the
// whole group is signalled on stop. Signal and exit handlers stop any group
// this process started.

import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, openSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import net from "node:net";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

const started = new Set();
let handlersInstalled = false;
// Override directories not yet removed. Removed on exit too, so a signal that
// calls process.exit before startWorker's finally block runs leaves nothing behind.
const overrideDirs = new Set();
let exitCleanupInstalled = false;

function signalGroup(child, signal) {
  try {
    process.kill(-child.pid, signal);
  } catch (error) {
    if (error.code !== "ESRCH") throw error;
  }
}

function installHandlers() {
  if (handlersInstalled) return;
  handlersInstalled = true;
  // Synchronous on exit: kill anything still running, whatever ended the process.
  process.on("exit", () => {
    for (const child of started) signalGroup(child, "SIGKILL");
  });
  for (const [signal, code] of [["SIGINT", 130], ["SIGTERM", 143], ["SIGHUP", 129]]) {
    process.on(signal, () => {
      for (const child of started) signalGroup(child, "SIGKILL");
      process.exit(code);
    });
  }
}

function installExitCleanup() {
  if (exitCleanupInstalled) return;
  exitCleanupInstalled = true;
  process.on("exit", () => {
    for (const dir of overrideDirs) rmSync(dir, { recursive: true, force: true });
  });
}

/**
 * The environment for a wrangler process started by the gate. Wrangler copies
 * process.env into the env-file values when CLOUDFLARE_INCLUDE_PROCESS_ENV is
 * true, so a shell value with the same name would replace the value the gate
 * signed with. The gate turns that off.
 */
export function wranglerChildEnv(base = process.env) {
  return { ...base, WRANGLER_SEND_METRICS: "false", CLOUDFLARE_INCLUDE_PROCESS_ENV: "false" };
}

/** A free TCP port on 127.0.0.1. */
export function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

export function wranglerScript(root) {
  const require = createRequire(join(root, "package.json"));
  const pkgPath = require.resolve("wrangler/package.json");
  const pkg = JSON.parse(readFileSync(pkgPath, "utf8"));
  const bin = typeof pkg.bin === "string" ? pkg.bin : pkg.bin.wrangler;
  return join(dirname(pkgPath), bin);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForExit(child, ms) {
  if (child.exitCode !== null || child.signalCode !== null) return true;
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), ms);
    child.once("exit", () => {
      clearTimeout(timer);
      resolve(true);
    });
  });
}

/** Stops the process group: SIGTERM, then SIGKILL after 5 seconds. */
export async function stopWorker(handle) {
  const { child } = handle;
  signalGroup(child, "SIGTERM");
  if (!(await waitForExit(child, 5000))) signalGroup(child, "SIGKILL");
  await waitForExit(child, 2000);
  // The group leader can exit while workerd is still running: wait for the group to empty.
  for (let i = 0; i < 20; i++) {
    try {
      process.kill(-child.pid, 0);
    } catch {
      break;
    }
    signalGroup(child, "SIGKILL");
    await sleep(100);
  }
  started.delete(child);
}

/**
 * One dotenv line value that wrangler reads back exactly. Wrangler's dotenv
 * parser keeps the text inside backticks as written (no escape sequences, so
 * ', " and \ are literal), and then runs variable expansion on every value,
 * where a `$` starts a reference and `\$` is the only escape. Each `$` is
 * therefore written as `\$`, which expansion turns back into `$`. A backtick
 * cannot appear inside a backtick-quoted value, and a line break ends the line.
 */
export function dotenvLiteral(key, value) {
  if (/[`\r\n]/.test(value)) {
    throw new Error(`${key} has a backtick or line break and cannot be passed to the Worker`);
  }
  return `\`${value.replace(/\$/g, "\\$")}\``;
}

/**
 * Writes the values the Worker must see that differ from dist/server/.dev.vars
 * to a new file: mode 0600, in a new directory (mkdtemp, mode 0700). Values go
 * to wrangler through this file, not on its command line, so they do not show
 * in the process list. The caller removes the directory with `remove()`.
 */
export function writeOverrideFile(values) {
  const lines = Object.entries(values).map(([key, value]) => `${key}=${dotenvLiteral(key, value)}`);
  const dir = mkdtempSync(join(tmpdir(), "ctp-page-gate-"));
  const remove = () => {
    overrideDirs.delete(dir);
    rmSync(dir, { recursive: true, force: true });
  };
  installExitCleanup();
  overrideDirs.add(dir);
  const file = join(dir, "overrides.env");
  try {
    writeFileSync(file, `${lines.join("\n")}\n`, { mode: 0o600 });
  } catch (error) {
    remove();
    throw error;
  }
  return { file, remove };
}

/**
 * Arguments for `wrangler dev`. Passing --env-file replaces wrangler's automatic
 * .dev.vars load, so the Worker's .dev.vars is listed first and the overrides
 * after it (later files win). Nothing secret is in these arguments.
 */
export function wranglerDevArgs({ port, envFiles }) {
  return [
    "dev",
    "--config",
    "dist/server/wrangler.json",
    "--ip",
    "127.0.0.1",
    "--port",
    String(port),
    ...envFiles.flatMap((file) => ["--env-file", file]),
  ];
}

/**
 * Starts the built Worker and waits until /api/health?check=db answers 200. That
 * route runs SELECT 1 through the Worker's database, so a 200 also proves the
 * database is reachable. Throws, with the end of the log, when the Worker exits
 * or does not become ready.
 *
 * The Worker gets three values from this run, overriding .dev.vars: DATABASE_URL
 * (the database the gate verified and wrote its sessions to), BETTER_AUTH_SECRET
 * (the secret the gate signed its cookies with) and BETTER_AUTH_URL (this port).
 */
export async function startWorker({ root, port, logPath, databaseUrl, secret, timeoutMs = 120000 }) {
  installHandlers();
  const origin = `http://127.0.0.1:${port}`;
  const devVars = join(root, "dist", "server", ".dev.vars");
  const overrides = writeOverrideFile({
    DATABASE_URL: databaseUrl,
    BETTER_AUTH_SECRET: secret,
    BETTER_AUTH_URL: origin,
    // The gate expects the import to be off, whatever this computer has in .dev.vars.
    HOMEWORK_IMPORT_TOKEN: "",
    HOMEWORK_APP_PRIVATE_KEY: "",
    GITHUB_APP_WEBHOOK_SECRET: "",
    GITHUB_APP_ID: "",
    GITHUB_APP_PRIVATE_KEY: "",
    GITHUB_APP_URL: "",
    // Signing in as a made-up person has to be off anywhere but under pnpm local.
    LOCAL_SIGN_IN: "",
    // And it never asks Haiku.
    CLASSROOM_ROUTER_KEY: "",
    CLASSROOM_ROUTER_USAGE_TOKEN: "",
    CLASSROOM_ROUTER_CREATE_TOKEN: "",
    CLASSROOM_ROUTER_PAUSE_TOKEN: "",
    CLASSROOM_ROUTER_LIMITS_TOKEN: "",
    CLASSROOM_ROUTER_BACKENDS_TOKEN: "",
    CLASSROOM_ROUTER_VOICES_TOKEN: "",
    CLASSROOM_ROUTER_SCOPES_TOKEN: "",
    CLASSROOM_ROUTER_BROUGHT_TOKEN: "",
    CLOUDFLARE_BILLING_TOKEN: "",
    CLOUDFLARE_ANALYTICS_TOKEN: "",
  });
  try {
    const envFiles = [...(existsSync(devVars) ? [devVars] : []), overrides.file];
    const out = openSync(logPath, "w");
    const child = spawn(process.execPath, [wranglerScript(root), ...wranglerDevArgs({ port, envFiles })], {
      cwd: root,
      detached: true,
      stdio: ["ignore", out, out],
      env: wranglerChildEnv(),
    });
    started.add(child);
    const handle = { child, origin, logPath, stop: () => stopWorker(handle) };

    const deadline = Date.now() + timeoutMs;
    let last = "no response yet";
    while (Date.now() < deadline) {
      if (child.exitCode !== null || child.signalCode !== null) {
        await stopWorker(handle);
        throw new Error(`wrangler exited before the Worker was ready (${child.exitCode ?? child.signalCode}). ${logTail(logPath)}`);
      }
      try {
        const res = await fetch(`${origin}/api/health?check=db`, { signal: AbortSignal.timeout(3000) });
        if (res.status === 200) return handle;
        last = `/api/health?check=db answered HTTP ${res.status}`;
      } catch (error) {
        last = error.message;
      }
      await sleep(500);
    }
    await stopWorker(handle);
    throw new Error(`the Worker was not ready after ${Math.round(timeoutMs / 1000)} s (${last}). ${logTail(logPath)}`);
  } finally {
    // wrangler reads its env files at startup; the Worker is ready (or failed) by now.
    overrides.remove();
  }
}

export function logTail(logPath, lines = 40) {
  try {
    const text = readFileSync(logPath, "utf8").trimEnd().split("\n");
    return `Last lines of ${logPath}:\n${text.slice(-lines).join("\n")}`;
  } catch {
    return `(no log at ${logPath})`;
  }
}
