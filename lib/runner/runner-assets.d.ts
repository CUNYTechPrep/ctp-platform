// Made by scripts/runner-assets/plugin.ts at build time.
declare module "virtual:runner-assets" {
  /** Folder of the runner's own files, for example "/_next/static/runner/1a2b3c/". */
  export const runnerBase: string;
  /** Folder of the Pyodide files, for example "/_next/static/runner/pyodide-314.0.8/". */
  export const pyodideBase: string;
}

declare module "*.py?raw" {
  const source: string;
  export default source;
}
