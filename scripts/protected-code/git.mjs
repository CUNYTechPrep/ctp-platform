// Reads two versions out of git without checking either one out.

import { execFileSync } from "node:child_process";
import { CODE } from "./program.mjs";
import { SCHEMA } from "./tables.mjs";

const NEEDED = (path) => CODE.test(path) || path === SCHEMA;

export function gitReader(cwd) {
  const git = (args, input) => execFileSync("git", args, { cwd, input, maxBuffer: 1 << 30 });

  const mergeBase = (one, other) => git(["merge-base", one, other]).toString().trim();

  const textOf = (commit, path) => git(["show", `${commit}:${path}`]).toString();

  /** Map from a path to its text, for the files the check looks into. */
  function filesAt(commit) {
    const entries = git(["ls-tree", "-r", "-z", commit]).toString().split("\0").filter(Boolean);
    const blobs = entries.flatMap((entry) => {
      const [, mode, id, path] = /^(\d+) \w+ (\w+)\t([\s\S]+)$/.exec(entry);
      return mode.startsWith("100") && NEEDED(path) ? [{ id, path }] : [];
    });
    const out = git(["cat-file", "--batch"], blobs.map(({ id }) => `${id}\n`).join(""));
    const files = new Map();
    let at = 0;
    for (const { path } of blobs) {
      const end = out.indexOf(10, at);
      const size = Number(out.subarray(at, end).toString().split(" ")[2]);
      files.set(path, out.subarray(end + 1, end + 1 + size).toString());
      at = end + 1 + size + 1;
    }
    return files;
  }

  function changesBetween(from, to) {
    const parts = git(["diff", "--raw", "-z", "--find-renames", "--no-abbrev", from, to]).toString().split("\0").filter(Boolean);
    const changes = [];
    while (parts.length > 0) {
      const [, mode, status] = /^:\d+ (\d+) \w+ \w+ (\w+)$/.exec(parts.shift());
      const first = parts.shift();
      const second = /^[RC]/.test(status) ? parts.shift() : first;
      changes.push({ path: status === "D" ? null : second, from: /^[AC]/.test(status) ? null : first, mode });
    }
    return changes;
  }

  return { mergeBase, textOf, filesAt, changesBetween };
}
