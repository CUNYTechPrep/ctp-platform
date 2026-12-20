// Runs the real `wrangler dev` (the same process the gate starts) against a
// scratch Worker that reports the length and SHA-256 of each binding. Values are
// never printed: the assertions compare hashes.

import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, openSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { freePort, startWorker, wranglerChildEnv, wranglerDevArgs, wranglerScript, writeOverrideFile } from "./worker.mjs";

const REPO_ROOT = fileURLToPath(new URL("../..", import.meta.url));
const WORKER_MJS = fileURLToPath(new URL("./worker.mjs", import.meta.url));
const READY_MS = 120000;

const sha256 = (text) => createHash("sha256").update(text, "utf8").digest("hex");

/** Values that wrangler's env-file parser and variable expansion treat specially. */
const CASES = [
  "$MISSING_GATE_VAR",
  "pre$MISSING_GATE_VAR-post",
  "a$b$",
  "back\\slash\\",
  "\\$HOME",
  "\\\\$HOME\\\\$x",
  "${HOME}",
  "${MISSING:-fallback}",
  "it's \"both\" kinds",
  "hash # and = sign",
  "  padded  ",
  "literal\\nnewline\\t",
  "postgresql://ctp:p%40ss#word$1@localhost:5432/ctp_dev",
];

/** A Worker that answers every request with {name: {len, sha}} for each binding it is given. */
function reportingWorker(names) {
  return `const NAMES = ${JSON.stringify(names)};
async function digest(text) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
export default {
  async fetch(request, env) {
    const out = {};
    for (const name of NAMES) {
      const value = env[name];
      out[name] = typeof value === "string" ? { len: value.length, sha: await digest(value) } : null;
    }
    return Response.json(out);
  },
};
`;
}

/** A project root shaped like the built app: dist/server holds the Worker config, node_modules points at this repo's. */
function scratchRoot(workerSource) {
  const root = mkdtempSync(join(tmpdir(), "ctp-page-gate-env-"));
  mkdirSync(join(root, "dist", "server"), { recursive: true });
  writeFileSync(join(root, "package.json"), "{}\n");
  symlinkSync(join(REPO_ROOT, "node_modules"), join(root, "node_modules"), "dir");
  writeFileSync(join(root, "dist", "server", "index.mjs"), workerSource);
  writeFileSync(
    join(root, "dist", "server", "wrangler.json"),
    JSON.stringify({ name: "gate-env-test", main: "index.mjs", compatibility_date: "2025-01-01" }),
  );
  return root;
}

async function pollHealth(origin, timeoutMs = READY_MS) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${origin}/api/health?check=db`, { signal: AbortSignal.timeout(3000) });
      if (res.status === 200) return res.json();
    } catch {
      // not listening yet
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error("the scratch Worker did not become ready");
}

function killGroup(child) {
  try {
    process.kill(-child.pid, "SIGKILL");
  } catch {
    // already gone
  }
}

const digestOf = (text) => ({ len: text.length, sha: sha256(text) });

describe("wrangler env-file loading (real wrangler dev)", () => {
  it(
    "gives the Worker every value exactly as written, for each character wrangler would change",
    async () => {
      const values = Object.fromEntries(CASES.map((value, i) => [`GATE_CASE_${i}`, value]));
      const root = scratchRoot(reportingWorker(Object.keys(values)));
      const overrides = writeOverrideFile(values);
      const logPath = join(root, "wrangler.log");
      const port = await freePort();
      const child = spawn(process.execPath, [wranglerScript(root), ...wranglerDevArgs({ port, envFiles: [overrides.file] })], {
        cwd: root,
        detached: true,
        stdio: ["ignore", openSync(logPath, "w"), openSync(logPath, "w")],
        env: wranglerChildEnv(),
      });
      try {
        await pollHealth(`http://127.0.0.1:${port}`);
        const body = await (await fetch(`http://127.0.0.1:${port}/`)).json();
        for (const [name, value] of Object.entries(values)) {
          expect(body[name], name).toEqual(digestOf(value));
        }
      } finally {
        killGroup(child);
        overrides.remove();
        rmSync(root, { recursive: true, force: true });
      }
    },
    READY_MS + 30000,
  );

  it(
    "startWorker gives the Worker the gate's values even when the shell exports the same names",
    async () => {
      const names = ["DATABASE_URL", "BETTER_AUTH_SECRET", "BETTER_AUTH_URL"];
      const root = scratchRoot(reportingWorker(names));
      const secret = "s3cret-with-$MISSING_GATE_VAR-and-'quotes'-and-\"dq\"-and-\\back";
      const databaseUrl = "postgresql://ctp:p%40ss#word$1@localhost:5432/ctp_dev";
      const saved = {
        BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET,
        DATABASE_URL: process.env.DATABASE_URL,
        CLOUDFLARE_INCLUDE_PROCESS_ENV: process.env.CLOUDFLARE_INCLUDE_PROCESS_ENV,
      };
      // Shell values with the same names. wrangler must not let them replace the gate's values.
      process.env.BETTER_AUTH_SECRET = "shell-value-that-must-not-win";
      process.env.DATABASE_URL = "postgresql://shell@example.invalid/db";
      process.env.CLOUDFLARE_INCLUDE_PROCESS_ENV = "true";
      let handle;
      try {
        handle = await startWorker({
          root,
          port: await freePort(),
          logPath: join(root, "wrangler.log"),
          databaseUrl,
          secret,
          timeoutMs: READY_MS,
        });
      } finally {
        for (const [key, value] of Object.entries(saved)) {
          if (value === undefined) delete process.env[key];
          else process.env[key] = value;
        }
      }
      try {
        const body = await (await fetch(`${handle.origin}/`)).json();
        expect(body.BETTER_AUTH_SECRET).toEqual(digestOf(secret));
        expect(body.DATABASE_URL).toEqual(digestOf(databaseUrl));
        expect(body.BETTER_AUTH_URL).toEqual(digestOf(handle.origin));
      } finally {
        await handle.stop();
        rmSync(root, { recursive: true, force: true });
      }
    },
    READY_MS + 30000,
  );

  it(
    "removes the override directory when a signal ends the gate while the Worker is starting",
    async () => {
      const root = scratchRoot("export default { fetch() { return new Response('starting', { status: 503 }); } };\n");
      const tmp = mkdtempSync(join(tmpdir(), "ctp-page-gate-tmp-"));
      const port = await freePort();
      const script = `
import { startWorker } from ${JSON.stringify(pathToFileURL(WORKER_MJS).href)};
startWorker({ root: ${JSON.stringify(root)}, port: ${port}, logPath: ${JSON.stringify(join(tmp, "wrangler.log"))},
  databaseUrl: "postgresql://ctp@localhost:5432/ctp_dev", secret: "x".repeat(40), timeoutMs: ${READY_MS} }).catch(() => {});
console.log("starting");
`;
      const child = spawn(process.execPath, ["--input-type=module", "-e", script], {
        env: { ...process.env, TMPDIR: tmp },
        stdio: ["ignore", "pipe", "ignore"],
      });
      try {
        await new Promise((resolve, reject) => {
          child.stdout.on("data", (chunk) => {
            if (String(chunk).includes("starting")) resolve();
          });
          child.on("exit", () => reject(new Error("the gate process exited before it started the Worker")));
        });
        await new Promise((resolve) => setTimeout(resolve, 3000));
        child.kill("SIGINT");
        const code = await new Promise((resolve) => child.on("exit", (exitCode) => resolve(exitCode)));
        expect(code).toBe(130);
        expect(readdirSync(tmp).filter((name) => name.startsWith("ctp-page-gate-"))).toEqual([]);
      } finally {
        child.kill("SIGKILL");
        rmSync(root, { recursive: true, force: true });
        rmSync(tmp, { recursive: true, force: true });
      }
    },
    READY_MS + 30000,
  );
});

