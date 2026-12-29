// Which feature flags protected code goes by. Each has to be on the locked list (lib/experiments/locked-flags.ts), or any fellow
// could turn protected code on or off. It follows what a protected file imports, and what those files import. So that this finds
// every flag, no file may hide one: each name is written out where it's asked for (docs/experiments.md#locked-flags).

import { posix } from "node:path";

import { resolver } from "./program.mjs";

const { dirname, join } = posix;

const FLAGS = "lib/experiments/flags.ts";
const ASSIGN = "lib/experiments/assign.ts";
/** What reads the tables, and what a protected file may import without going by a flag. Ryan owns each one. */
export const FLAG_FILES = [FLAGS, ASSIGN, "lib/experiments/flag-changes.ts", "lib/experiments/flag-overview.ts", "lib/experiments/results.ts"];
/** They have the settings of every flag, for the pages that show them. */
const READERS = new Set(["lib/experiments/flag-overview.ts", "lib/experiments/results.ts"]);
const SHOWS = /^app\/platform\/(flags|experiments)\//;
const ASKS = new Set(["isFlagEnabled", "flagVersion", "flagAppliesTo"]);
const TABLES = /^(featureFlag|flagTest)$|\b(feature_flags|flag_tests)\b/;
/** They load a file by an address that they make up: the code runner, in the browser. */
export const LOADS_BY_ADDRESS = ["lib/runner/frame/worker-python.ts", "lib/runner/frame/worker-typescript.ts"];

/** Whether import.meta.glob would load it. A pattern that's more than stars, or that doesn't start with "/" or "." like "@/", counts as one that does. */
function globHas(pattern, from, path) {
  if (!/^(\/|\.\.?\/)/.test(pattern) || /[{}[\]()?\\]/.test(pattern)) return true;
  const full = pattern.startsWith("/") ? pattern.slice(1) : join(dirname(from), pattern);
  const source = full.replace(/[.+^$|\\{}[\]()?]/g, "\\$&").replace(/\*\*\/|\*\*|\*/g, (star) => ({ "**/": "(?:.*/)?", "**": ".*", "*": "[^/]*" })[star]);
  return new RegExp(`^${source}$`).test(path);
}

/** Whether a glob's patterns start where they're written. The `base` option starts them somewhere else, and it could be in options that aren't written out. */
function startsHere(ts, options) {
  if (!options) return true;
  return ts.isObjectLiteralExpression(options) && options.properties.every((one) => one.name && (ts.isIdentifier(one.name) || ts.isStringLiteralLike(one.name)) && one.name.text !== "base");
}

/** Whether a glob only takes the text or the address of its files, so none of them runs. */
function onlyContent(ts, options) {
  if (!options || !ts.isObjectLiteralExpression(options)) return false;
  return options.properties.some((one) => ts.isPropertyAssignment(one) && one.name.getText().replace(/["']/g, "") === "query" && ts.isStringLiteralLike(one.initializer) && /^\?(raw|url)$/.test(one.initializer.text));
}

/** One file: the flags it asks for, the files it imports, and what would hide a flag. */
function readFile(ts, path, text, resolve, paths) {
  const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, path.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const found = { asks: [], imports: new Set(), hides: [], assigns: null };
  const names = new Set();
  const line = (node) => source.getLineAndCharacterOfPosition(node.getStart()).line + 1;
  const hides = (node, why) => found.hides.push({ line: line(node), why });
  const isHome = FLAG_FILES.includes(path);
  const goesTo = (node, specifier) => {
    const to = specifier && resolve(specifier.text, path);
    if (!to) return null;
    found.imports.add(to);
    if (to === ASSIGN) found.assigns ??= line(node);
    if (READERS.has(to) && !SHOWS.test(path) && !isHome) hides(node, "reads the settings of every flag. Ask isFlagEnabled");
    return to;
  };
  const whole = (node) => hides(node, "passes the flag functions on. Import isFlagEnabled by its name where you ask");

  (function visit(node) {
    if (ts.isImportDeclaration(node)) {
      const clause = node.importClause;
      const bound = clause?.namedBindings;
      if (clause?.isTypeOnly) return;
      if (bound && ts.isNamedImports(bound) && !clause.name && bound.elements.length > 0 && bound.elements.every((one) => one.isTypeOnly)) return;
      if (bound && ts.isNamedImports(bound) && bound.elements.some((one) => (one.propertyName ?? one.name).text === "createRequire")) hides(node, "makes a require of its own");
      if (goesTo(node, node.moduleSpecifier) !== FLAGS || isHome) return;
      if (bound && ts.isNamespaceImport(bound)) whole(node);
      if (bound && ts.isNamedImports(bound)) for (const one of bound.elements) if (!one.isTypeOnly && ASKS.has((one.propertyName ?? one.name).text)) names.add(one.name.text);
      return;
    }
    if (ts.isExportDeclaration(node)) {
      if (!node.isTypeOnly && node.moduleSpecifier && goesTo(node, node.moduleSpecifier) === FLAGS) {
        const listed = node.exportClause && ts.isNamedExports(node.exportClause) ? node.exportClause.elements : null;
        if (!listed || listed.some((one) => !one.isTypeOnly && ASKS.has((one.propertyName ?? one.name).text))) whole(node);
      }
    }
    if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference) && !node.isTypeOnly && goesTo(node, node.moduleReference.expression) === FLAGS) whole(node);
    if (ts.isCallExpression(node)) {
      const called = node.expression;
      const loads = called.kind === ts.SyntaxKind.ImportKeyword || (ts.isIdentifier(called) && called.text === "require");
      if (loads) {
        const [address] = node.arguments;
        if (address && ts.isStringLiteralLike(address)) {
          if (goesTo(node, address) === FLAGS && !isHome) whole(node);
        } else if (!LOADS_BY_ADDRESS.includes(path)) hides(node, "loads a file without its address written out");
      }
      if (called.getText(source).replace(/\s|<.*$/gs, "") === "import.meta.glob") {
        const patterns = node.arguments[0] && ts.isArrayLiteralExpression(node.arguments[0]) ? [...node.arguments[0].elements] : [node.arguments[0]];
        if (!startsHere(ts, node.arguments[1]) || patterns.some((one) => !one || !ts.isStringLiteralLike(one) || (!one.text.startsWith("!") && FLAG_FILES.some((file) => globHas(one.text, path, file))))) whole(node);
        // Like an import of each file it matches, also one that's added later. What a "!" leaves out still counts.
        else if (!onlyContent(ts, node.arguments[1])) for (const { text: pattern } of patterns) if (!pattern.startsWith("!")) for (const to of paths) if (globHas(pattern, path, to)) found.imports.add(to);
      }
    }
    // Any other way to get at require, like createRequire(import.meta.url).
    if (ts.isIdentifier(node) && node.text === "createRequire") hides(node, "makes a require of its own");
    if (!isHome && ((ts.isIdentifier(node) && /^(featureFlag|flagTest)$/.test(node.text)) || ((ts.isStringLiteralLike(node) || ts.isTemplateHead(node) || ts.isTemplateMiddleOrTemplateTail(node)) && TABLES.test(node.text)))) hides(node, "reads the table of flags itself. Ask isFlagEnabled");
    ts.forEachChild(node, visit);
  })(source);

  if (names.size > 0)
    (function uses(node) {
      if (ts.isImportDeclaration(node)) return;
      if (ts.isIdentifier(node) && names.has(node.text)) {
        const call = ts.isCallExpression(node.parent) && node.parent.expression === node ? node.parent : null;
        const key = call?.arguments[1];
        // A spread before it moves the name along.
        if (key && ts.isStringLiteralLike(key) && !ts.isSpreadElement(call.arguments[0])) found.asks.push({ line: line(node), key: key.text });
        else hides(node, "asks for a flag without its name written out");
      }
      ts.forEachChild(node, uses);
    })(source);
  return found;
}

/** What's wrong, in words. `files` is all of the platform's own code, not only the protected part. */
export function flagProblems(ts, files, owners, locked) {
  const resolve = resolver(files);
  const read = new Map([...files].map(([path, text]) => [path, readFile(ts, path, text, resolve, [...files.keys()])]));
  const problems = new Set([...read].flatMap(([path, { hides }]) => hides.map(({ line, why }) => `${path}:${line} ${why}`)));
  const reached = new Map();
  for (const path of read.keys()) {
    if (!owners.protectedBy(path)) continue;
    const queue = [path];
    for (const at of queue) {
      if (reached.has(at)) continue;
      reached.set(at, path);
      if (!FLAG_FILES.includes(at)) queue.push(...(read.get(at)?.imports ?? []));
    }
  }
  for (const [path, from] of reached) {
    const one = read.get(path);
    if (!one || FLAG_FILES.includes(path)) continue;
    const by = path === from ? "" : ` for ${from}`;
    for (const { line, key } of one.asks) if (!locked.includes(key)) problems.add(`${path}:${line} uses ${key}${by}, which isn't in lib/experiments/locked-flags.ts`);
    if (one.assigns) problems.add(`${path}:${one.assigns} goes by an experiment${by}. Protected code can only go by a locked flag`);
  }
  return [...problems].sort();
}
