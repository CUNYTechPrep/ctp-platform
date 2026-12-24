import { describe, expect, it } from "vitest";

import { buildRunnerFiles, withRunnerHeaders } from "./plugin";

describe("withRunnerHeaders", () => {
  it("adds both rules to an empty file, and nothing the second time", () => {
    const once = withRunnerHeaders("");
    expect(once).toContain("/_next/static/*\n  Cache-Control: public, max-age=31536000, immutable");
    expect(once).toContain("/_next/static/runner/*\n  Access-Control-Allow-Origin: *");
    expect(withRunnerHeaders(once)).toBe(once);
  });

  it("keeps what vinext or anyone else wrote", () => {
    const theirs = "/_next/static/*\n  Cache-Control: theirs\n";
    expect(withRunnerHeaders(theirs).startsWith(theirs)).toBe(true);
    expect(withRunnerHeaders(theirs).match(/Cache-Control/g)).toHaveLength(1);
  });
});

describe("buildRunnerFiles", () => {
  it("builds one file per worker and copies Python", async () => {
    const { runnerBase, pyodideBase, files } = await buildRunnerFiles();
    const names = [...files.keys()];
    for (const name of ["frame.js", "worker-typescript.js", "worker-python.js"]) expect(names).toContain(`${runnerBase.slice(1)}${name}`);
    expect(names).toContain(`${pyodideBase.slice(1)}pyodide.asm.wasm`);
    // Workers Static Assets refuses files over 25 MiB.
    for (const file of files.values()) expect(file.byteLength).toBeLessThan(25 * 1024 * 1024);
  }, 30_000);
});
