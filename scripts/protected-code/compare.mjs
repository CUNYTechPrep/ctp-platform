// What a PR changes about protected code: the difference between two versions, as a list of
// findings (docs/protected-code.md). It reads and compares, and never runs anything.

import { load } from "./program.mjs";
import { marksOf, marksTakenOff, readTables, SCHEMA } from "./tables.mjs";
import { scan } from "./uses.mjs";

const PLAIN_PUBLIC = /\.(avif|gif|ico|jpe?g|json|mp4|pdf|png|txt|webm|webp|woff2?)$/i;

/** Where a file under app/ answers. Next leaves out (groups) and @slots. */
const addressOf = (path) =>
  `/${path
    .replace(/^app\//, "")
    .split("/")
    .slice(0, -1)
    .filter((part) => !/^(\(.*\)|@.*)$/.test(part))
    .join("/")}/`;

function fileFindings({ path, from, mode }, owners) {
  const isProtected = [path, from].find((each) => each && owners.protectedBy(each));
  if (isProtected) return [{ kind: "file", path: isProtected }];
  if (path === null) return [];
  const found = [];
  if (mode === "120000" || mode === "160000") found.push({ kind: "around", how: "link", path, line: 1 });
  if (path.startsWith("public/") && !PLAIN_PUBLIC.test(path)) found.push({ kind: "around", how: "public", path, line: 1 });
  if (/^app\/.*\/(route|page|layout|template|default)\.\w+$/.test(path)) {
    const taken = owners.rules.find((rule) => rule.isProtected && rule.owners.length > 0 && rule.path.startsWith("/app/") && addressOf(path).startsWith(rule.path.slice("/app".length)));
    if (taken) found.push({ kind: "around", how: "place", what: addressOf(path), path, line: 1 });
  }
  return found;
}

/** The ones in `items` with no partner in `others`. Two that are the same need two partners. */
function without(items, others, keyOf) {
  const left = new Map();
  for (const other of others) left.set(keyOf(other), (left.get(keyOf(other)) ?? 0) + 1);
  return items.filter((item) => {
    const count = left.get(keyOf(item)) ?? 0;
    if (count > 0) left.set(keyOf(item), count - 1);
    return count === 0;
  });
}

/**
 * @param ts The TypeScript package.
 * @param base, head Maps from a path to its text.
 * @param changes One for each changed file: `path` now, `from` before (null for none), `mode` now.
 * @param owners What readOwners() makes of main's CODEOWNERS.
 * @param schema Main's schema, which has the marks.
 */
export function compare(ts, { base, head, changes, owners, schema = base.get(SCHEMA) ?? "" }) {
  const findings = changes.flatMap((change) => fileFindings(change, owners));
  if (base.size === 0 && head.size === 0) return findings;
  const [mine, theirs] = [base, head].map((files) => readTables(files.get(SCHEMA) ?? ""));
  const marks = marksOf(readTables(schema), theirs);
  for (const mark of marksTakenOff(mine, theirs)) findings.push({ kind: "mark", path: SCHEMA, ...mark });

  const renamed = new Map(changes.filter(({ path, from }) => path && from && path !== from).map(({ path, from }) => [from, path]));
  const now = (path) => renamed.get(path) ?? path;
  const before = new Map([...renamed].map(([from, path]) => [path, from]));
  const is = scan(ts, load(ts, head), owners, marks);
  // Code that already called a function isn't new when that function only now reaches something protected.
  const known = new Set(is.wrappers.map(({ path, name }) => `${before.get(path) ?? path} ${name}`));
  const was = scan(ts, load(ts, base), owners, marks, known);
  for (const each of [...was.uses, ...was.checks, ...was.entries, ...was.wrappers]) each.path = now(each.path);
  for (const use of was.uses) if (use.through !== undefined) use.from = now(use.from);

  const useKey = ({ path, kind, how, what, from, access, text }) => [path, kind, how, what, from, access, text].join("\0");
  const thingKey = ({ path, kind, how, what, from, access }) => [path, kind, how, what, from, access].join("\0");
  const gone = new Set(without(was.uses, is.uses, useKey).map(thingKey));
  const seen = new Set();
  for (const use of without(is.uses, was.uses, useKey)) {
    const key = `${thingKey(use)}\0${use.line}`;
    if (seen.has(key)) continue;
    seen.add(key);
    findings.push({ ...use, changed: gone.has(thingKey(use)) });
  }

  const wrapped = new Map(was.wrappers.map((each) => [`${each.path} ${each.name}`, each.text]));
  const touched = new Set(changes.map(({ path }) => path));
  for (const { path, name, line, through, text } of is.wrappers) {
    if (!touched.has(path)) continue;
    const old = wrapped.get(`${path} ${name}`);
    // When a line of it is in the list already, that says it.
    if (old === undefined || (old !== text && !findings.some((each) => each.path === path))) findings.push({ kind: "wrapper", path, line, name, through, changed: old !== undefined });
  }

  const checkKey = ({ path, name, text }) => [path, name, text].join("\0");
  const added = without(is.checks, was.checks, checkKey);
  for (const check of without(was.checks, is.checks, checkKey)) {
    if (!head.has(check.path)) continue; // The whole file is gone, with what it checked for.
    const isNext = (byName) => (each) => each.path === check.path && (byName ? each.name === check.name : !each.isAfter && !check.isAfter);
    const next = [true, false].map((byName) => added.findIndex(isNext(byName))).find((index) => index !== -1);
    const [instead] = next === undefined ? [] : added.splice(next, 1);
    // When the check asks the same as before, it's what happens with the answer that changed.
    const part = instead?.shown === check.shown ? "text" : "shown";
    findings.push({ kind: "check", path: check.path, line: instead?.line ?? null, name: check.name, was: check[part], now: instead?.[part] ?? null });
  }
  const early = new Set();
  for (const check of is.checks) {
    const before = was.checks.filter(({ path, name }) => path === check.path && name === check.name);
    if (before.length === 0) continue;
    const known = new Set(before.flatMap((each) => each.before.map(({ text }) => text)));
    for (const { text, line } of check.before) {
      if (known.has(text) || is.checks.some((each) => each.path === check.path && each.line === line)) continue;
      const key = `${check.path}\0${line}`;
      if (!early.has(key)) findings.push({ kind: "early", path: check.path, line, name: check.name, text });
      early.add(key);
    }
  }

  const wasOpen = new Set(was.entries.filter(({ isOpen }) => isOpen).map(({ path, name }) => `${path}\0${name}`));
  for (const entry of is.entries) if (entry.isOpen && !wasOpen.has(`${entry.path}\0${entry.name}`)) findings.push({ kind: "open", path: entry.path, line: entry.line, name: entry.name, what: entry.what });

  return findings;
}
