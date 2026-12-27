// Gives TypeScript a set of files that were only read, never checked out or run, so it can
// say what each name in them really is.

import { dirname, join, posix } from "node:path";
import { clientTypes, readTables } from "./tables.mjs";

export const CODE = /\.(tsx?|jsx?|mts|cts|mjs|cjs|mdx)$/;
const CLIENT = "generated/prisma/client.d.ts";
/** Vite's order, not TypeScript's. With both x.js and x.ts there, the site runs x.js. */
const ENDINGS = ["", ".mjs", ".js", ".mts", ".ts", ".jsx", ".tsx", ".cjs", ".cts"];

/** The import and export lines of a help page, on the lines they were on. */
export function codeOfMdx(text) {
  let fenced = false;
  let open = false;
  return text
    .split("\n")
    .map((line) => {
      if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
      else if (!fenced && (open || /^(import|export)\b/.test(line))) {
        open = line.trim() !== "" && !/;\s*$|from\s*["'][^"']+["']\s*$/.test(line);
        return line;
      }
      return "";
    })
    .join("\n");
}

/** @param files Map from a path in the repo to its text. */
export function resolver(files) {
  const find = (path) => {
    const typescript = path.replace(/\.(m|c)?js(x)?$/, ".$1ts$2");
    for (const base of [path, typescript, `${path}/index`]) for (const ending of ENDINGS) if (files.has(base + ending)) return base + ending;
    return null;
  };
  return (specifier, from) => {
    const path = specifier.replace(/[?#].*$/, "");
    if (/^(@\/|\/|\.\.?(\/|$))/.test(path) === false) return null;
    const full = path.startsWith("@/") ? path.slice(2) : path.startsWith("/") ? path.slice(1) : posix.join(posix.dirname(from), path);
    if (/^generated\/prisma(-node)?\/client$/.test(full)) return CLIENT;
    return find(posix.normalize(full));
  };
}

const sources = new Map();

/** @param ts The TypeScript package, so a test and the check can each bring their own. */
export function load(ts, files) {
  // TypeScript only opens a help page when it's named like code.
  const code = new Map([...files].filter(([path]) => CODE.test(path) && !path.endsWith(".d.ts")).map(([path, content]) => (path.endsWith(".mdx") ? [`${path}.tsx`, codeOfMdx(content)] : [path, content])));
  const tables = readTables(files.get("prisma/schema.prisma") ?? "");
  const resolve = resolver(code);
  const lib = dirname(ts.getDefaultLibFilePath({}));
  const text = (name) => {
    if (name === CLIENT) return clientTypes(tables);
    if (code.has(name)) return code.get(name);
    return name.startsWith(`${lib}/lib.`) ? ts.sys.readFile(name) : undefined;
  };
  const kindOf = (name) => (name.endsWith(".tsx") ? ts.ScriptKind.TSX : /\.[mc]?ts$/.test(name) ? ts.ScriptKind.TS : ts.ScriptKind.JSX);
  const host = {
    fileExists: (name) => text(name) !== undefined,
    readFile: text,
    getSourceFile(name, options) {
      const content = text(name);
      if (content === undefined) return undefined;
      const key = `${name}\0${content}`;
      if (!sources.has(key)) sources.set(key, ts.createSourceFile(name, content, options, true, kindOf(name)));
      return sources.get(key);
    },
    getDefaultLibFileName: () => join(lib, "lib.es2022.full.d.ts"),
    getDefaultLibLocation: () => lib,
    getCurrentDirectory: () => "",
    getCanonicalFileName: (name) => name,
    useCaseSensitiveFileNames: () => true,
    getNewLine: () => "\n",
    writeFile() {},
    resolveModuleNameLiterals: (literals, from) =>
      literals.map(({ text: specifier }) => {
        const found = resolve(specifier, from);
        return { resolvedModule: found ? { resolvedFileName: found, extension: /(\.d)?\.\w+$/.exec(found)?.[0] ?? ".ts", isExternalLibraryImport: false } : undefined };
      }),
  };
  const options = { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler, jsx: ts.JsxEmit.Preserve, allowJs: true, checkJs: false, strict: true, noEmit: true, skipLibCheck: true, types: [], resolvePackageJsonImports: false, resolvePackageJsonExports: false, allowImportingTsExtensions: true, allowArbitraryExtensions: true };
  const program = ts.createProgram({ rootNames: [CLIENT, ...code.keys()], options, host });
  return { program, checker: program.getTypeChecker(), code, tables, resolve, clientFile: CLIENT };
}
