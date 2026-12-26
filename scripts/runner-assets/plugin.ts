// Vite plugin that puts the code runner's files next to the app's other static
// files, under /_next/static/runner/:
//
//   <hash>/frame.js, worker-typescript.js, worker-python.js   built from lib/runner/frame
//   pyodide-<version>/...                                     copied from node_modules/pyodide
//
// Two folders, so a change to our own code doesn't make anyone download Python
// again. The files are public and get "Access-Control-Allow-Origin: *", because
// the locked frame has no origin of its own and counts as another site.

import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { build, type Plugin } from "vite";

import { ROBOTS_HEADER, ROBOTS_RULE } from "../../lib/robots";

const VIRTUAL_ID = "virtual:runner-assets";
const FRAME_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "../../lib/runner/frame");
const ENTRIES = ["frame", "worker-typescript", "worker-python"] as const;
const PYODIDE_FILES = ["pyodide.mjs", "pyodide.asm.mjs", "pyodide.asm.wasm", "python_stdlib.zip", "pyodide-lock.json"];
const ROOT = "_next/static/runner";

const CONTENT_TYPES: Record<string, string> = {
  js: "text/javascript",
  mjs: "text/javascript",
  json: "application/json",
  wasm: "application/wasm",
  zip: "application/zip",
};

export type RunnerFiles = { runnerBase: string; pyodideBase: string; files: Map<string, Uint8Array> };

async function bundle(entry: string): Promise<string> {
  const result = await build({
    configFile: false,
    logLevel: "error",
    build: {
      write: false,
      target: "es2022",
      modulePreload: false,
      // One file each: a worker made from a blob can't import a neighbour by a relative path.
      rolldownOptions: { input: join(FRAME_DIR, `${entry}.ts`), output: { format: "es", codeSplitting: false } },
    },
  });
  const output = "output" in result ? result.output : [];
  const [chunk] = output;
  if (output.length !== 1 || chunk?.type !== "chunk") throw new Error(`runner-assets: expected one file for ${entry}, got ${output.length}`);
  return chunk.code;
}

/** Every runner file, keyed by its path from the site's root. */
export async function buildRunnerFiles(): Promise<RunnerFiles> {
  const pyodideDir = dirname(createRequire(import.meta.url).resolve("pyodide/package.json"));
  const { version } = JSON.parse(await readFile(join(pyodideDir, "package.json"), "utf8")) as { version: string };
  const code = await Promise.all(ENTRIES.map(async (entry) => [entry, await bundle(entry)] as const));

  const hash = createHash("sha256");
  for (const [, text] of code) hash.update(text);
  const runner = `${ROOT}/${hash.digest("hex").slice(0, 12)}`;
  const pyodide = `${ROOT}/pyodide-${version}`;

  const files = new Map<string, Uint8Array>();
  for (const [entry, text] of code) files.set(`${runner}/${entry}.js`, Buffer.from(text));
  for (const name of PYODIDE_FILES) files.set(`${pyodide}/${name}`, await readFile(join(pyodideDir, name)));
  return { runnerBase: `/${runner}/`, pyodideBase: `/${pyodide}/`, files };
}

export function runnerAssets(): Plugin {
  let built: Promise<RunnerFiles> | null = null;
  const runnerFiles = () => (built ??= buildRunnerFiles());

  return {
    name: "ctp-runner-assets",
    resolveId: (id) => (id === VIRTUAL_ID ? `\0${VIRTUAL_ID}` : undefined),
    async load(id) {
      if (id !== `\0${VIRTUAL_ID}`) return undefined;
      const { runnerBase, pyodideBase } = await runnerFiles();
      return `export const runnerBase = ${JSON.stringify(runnerBase)};\nexport const pyodideBase = ${JSON.stringify(pyodideBase)};`;
    },
    configureServer(server) {
      // The frame and its workers are bundled here and not by the dev server, so a
      // change to them has to throw the bundle away.
      server.watcher.on("change", (path) => {
        if (!built || !path.startsWith(dirname(FRAME_DIR))) return;
        built = null;
        for (const environment of Object.values(server.environments)) {
          const module = environment.moduleGraph.getModuleById(`\0${VIRTUAL_ID}`);
          if (module) environment.moduleGraph.invalidateModule(module);
        }
      });
      server.middlewares.use((request, response, next) => {
        const path = (request.url ?? "").split("?")[0]!.slice(1);
        if (!path.startsWith(`${ROOT}/`)) return next();
        runnerFiles().then(({ files }) => {
          const file = files.get(path);
          if (!file) return next();
          response.setHeader("content-type", CONTENT_TYPES[path.split(".").pop()!] ?? "application/octet-stream");
          response.setHeader("access-control-allow-origin", "*");
          response.end(file);
        }, next);
      });
    },
    async generateBundle() {
      if (this.environment.name !== "client") return;
      for (const [fileName, source] of (await runnerFiles()).files) this.emitFile({ type: "asset", fileName, source });
    },
    closeBundle: {
      order: "post",
      async handler() {
        if (this.environment.name !== "client") return;
        const { outDir } = this.environment.config.build;
        const path = join(resolve(this.environment.config.root, outDir), "_headers");
        const current = await readFile(path, "utf8").catch(() => "");
        await writeFile(path, withRunnerHeaders(current));
      },
    },
  };
}

/**
 * The client folder's _headers file with the runner's rule in it. vinext only
 * writes its own rule (cache hashed files for a year) when there is no file
 * yet, so this keeps that rule too. Search engines are asked to stay out of every file.
 */
export function withRunnerHeaders(current: string): string {
  let text = current;
  const add = (path: string, comment: string, header: string) => {
    if (text.split(/\r?\n/).includes(path)) return;
    text += `${text === "" ? "" : "\n"}# ${comment}\n${path}\n  ${header}\n`;
  };
  add("/*", "Nothing here is for search engines (lib/robots.ts)", `${ROBOTS_HEADER}: ${ROBOTS_RULE}`);
  add("/_next/static/*", "File names hold a hash or a version, so browsers can keep them", "Cache-Control: public, max-age=31536000, immutable");
  add(`/${ROOT}/*`, "The code runner's locked frame counts as another site (docs/code-runner.md)", "Access-Control-Allow-Origin: *");
  return text;
}
