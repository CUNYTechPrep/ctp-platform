import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { crc32, deflateRawSync, deflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";

import { parseProblem } from "./problem-files";
import { findProblems, readProblem } from "./repo-files";
import { MAX_STARTER_ZIP, starterZipProblems } from "./starter-zip";

type Files = Record<string, string | Buffer>;
/** A zip the plain way. `mode` is for a file that isn't a normal one, `says` for a size that isn't true, `calls` for another name next to the file itself, `extra` for more about each file, `sum` for a checksum that's off, `comment` for one at the end, and `method` for another way to pack it next to the file itself. */
function zipOf(files: Files, { mode = 0o100644, says, calls = {}, extra = Buffer.alloc(0), sum, comment = "", method }: { method?: number; mode?: number; says?: number; calls?: Record<string, string>; extra?: Buffer; sum?: number; comment?: string } = {}): Uint8Array {
  const [parts, list]: [Buffer[], Buffer[]] = [[], []];
  let at = 0;
  for (const [path, text] of Object.entries(files)) {
    const [name, own, content] = [Buffer.from(path), Buffer.from(calls[path] ?? path), Buffer.from(text)];
    const packed = deflateRawSync(content);
    const [local, entry] = [Buffer.alloc(30), Buffer.alloc(46)];
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(method ?? 8, 8);
    local.writeUInt16LE(own.length, 26);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(8, 10);
    entry.writeUInt32LE(sum ?? crc32(content), 16);
    entry.writeUInt32LE(packed.length, 20);
    entry.writeUInt32LE(says ?? content.length, 24);
    entry.writeUInt16LE(name.length, 28);
    entry.writeUInt16LE(extra.length, 30);
    entry.writeUInt32LE((mode << 16) >>> 0, 38);
    entry.writeUInt32LE(at, 42);
    parts.push(local, own, packed);
    list.push(entry, name, extra);
    at += 30 + own.length + packed.length;
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(at, 16);
  end.writeUInt16LE(Buffer.from(comment).length, 20);
  return new Uint8Array(Buffer.concat([...parts, ...list, end, Buffer.from(comment)]));
}

/** One thing in git's history, the way git keeps it. */
function object(kind: string, content: Buffer): [string, Buffer] {
  const all = Buffer.concat([Buffer.from(`${kind} ${content.length}\0`), content]);
  const id = createHash("sha1").update(all).digest("hex");
  return [`.git/objects/${id.slice(0, 2)}/${id.slice(2)}`, deflateSync(all)];
}
const tree = (...names: string[]) => object("tree", Buffer.concat(names.map((name) => Buffer.concat([Buffer.from(`100644 ${name}\0`), Buffer.alloc(20)]))));
const commit = (message: string) => object("commit", Buffer.from(`tree ${"0".repeat(40)}\nauthor Made-up starter <starter@example.com> 0 +0000\n\n${message}\n`));
const idOf = ([path]: [string, Buffer]) => path.slice(".git/objects/".length).replace("/", "");
const FIRST = commit("Start");
const REPO: Files = { ".git/HEAD": "ref: refs/heads/main\n", ".git/config": "[core]\n\tbare = false\n", ".git/refs/heads/main": `${idOf(FIRST)}\n`, "README.md": "Notes", ...Object.fromEntries([tree("README.md"), FIRST]) };
const wrong = (more: Files, secrets?: string[]) => starterZipProblems(zipOf({ ...REPO, ...more }), secrets).join(" ");
const example = () => new Uint8Array(readFileSync(new URL("../../examples/homework/spring-2027/week-01/05-tidy-notes/starter.zip", import.meta.url)));

describe("the starter code of an Interview Prep Task", () => {
  it("takes a git repo at the top or in one folder", () => {
    expect(starterZipProblems(zipOf(REPO))).toEqual([]);
    expect(starterZipProblems(zipOf(Object.fromEntries(Object.entries(REPO).map(([path, text]) => [`tidy-notes/${path}`, text]))))).toEqual([]);
    // One that git and a zip program made, with a second branch.
    expect(starterZipProblems(example())).toEqual([]);
    expect(wrong({ ".git/hooks/pre-commit.sample": "", ".env.example": "", "src/tests.json": "", "src/resolution.ts": "" })).toBe("");
  });

  it("refuses what isn't a repo that's ready to use", () => {
    for (const bytes of [new Uint8Array(0), new TextEncoder().encode("PK, not a zip"), zipOf({}), example().subarray(0, 3000)]) expect(starterZipProblems(bytes)).toEqual(["starter.zip can't be read as a zip file."]);
    expect(starterZipProblems(zipOf({ "README.md": "Notes" }))).toEqual([expect.stringContaining("no git repo")]);
    expect(starterZipProblems(new Uint8Array(MAX_STARTER_ZIP + 1))).toEqual(["starter.zip can be 1 MB at most."]);
    expect(wrong({ ".git/HEAD": "ref: refs/heads/other\n" })).toContain("main");
    // It has to lead to a commit that's in there, not to a folder or to nothing. Git can keep the names in one file too.
    for (const id of ["", "0".repeat(40), idOf(tree("README.md"))]) expect(wrong({ ".git/refs/heads/main": id }), id).toContain("main");
    const { ".git/refs/heads/main": _main, ...rest } = REPO;
    for (const [id, says] of [[idOf(FIRST), []], ["0".repeat(40), [expect.stringContaining("main")]]] as const) expect(starterZipProblems(zipOf({ ...rest, ".git/packed-refs": `# pack-refs\n${id} refs/heads/main\n` }))).toEqual(says);
    expect(starterZipProblems(zipOf({ "a/.git/HEAD": "ref: refs/heads/main\n", "b.txt": "" })).join(" ")).toContain("next to the folder");
  });

  it("takes a comment at the end of the zip, and refuses a file that's damaged", () => {
    expect(starterZipProblems(zipOf(REPO, { comment: "Week 1 notes" }))).toEqual([]);
    // Another end in the comment.
    expect(starterZipProblems(zipOf(REPO, { comment: "Week 1 PK\x05\x06 notes" }))).toEqual(["starter.zip can't be read as a zip file."]);
    expect(starterZipProblems(zipOf(REPO, { method: 0 }))).toEqual(["starter.zip can't be read as a zip file."]);
    // Another zip before it.
    const two = Buffer.concat([zipOf(REPO), zipOf(REPO)]);
    two.writeUInt32LE(zipOf(REPO).length + two.readUInt32LE(two.length - 6), two.length - 6);
    expect(starterZipProblems(two)).toEqual(["starter.zip can't be read as a zip file."]);
    expect(starterZipProblems(zipOf(REPO, { sum: 0 }))).toEqual(["starter.zip can't be read as a zip file."]);
    expect(starterZipProblems(new Uint8Array([...zipOf(REPO), 0]))).toEqual(["starter.zip can't be read as a zip file."]);
  });

  it("refuses what could do harm on someone's computer, or came along from somebody else's", () => {
    expect(wrong({ "../out.txt": "" })).toContain("outside of its folder");
    expect(starterZipProblems(zipOf(REPO, { mode: 0o120777 })).join(" ")).toContain("a link to another file");
    expect(wrong({ ".git/hooks/post-checkout": "" })).toContain("a hook");
    for (const setting of ['[remote "origin"]\n\turl = https://github.com/a/b', "[user]\n\tname = Someone", "[core]\n\tsshCommand = something", "[core]\n\trepositoryformatversion = 999", "[core]\n\tbare = true"]) expect(wrong({ ".git/config": setting }), setting).toContain(".git/config");
    expect(wrong({ "node_modules/a/index.js": "" })).toContain("node_modules is in starter.zip");
    expect(wrong({ ".env": "" })).toContain(".env is in");
  });

  it("takes only what a new repo has in .git, and only one repo", () => {
    const fine = [".git/description", ".git/info/exclude", ".git/ORIG_HEAD", ".git/packed-refs", ".git/logs/HEAD", ".git/logs/refs/heads/notes/one", ".git/refs/heads/notes/one", ".git/refs/tags/v1"];
    expect(wrong(Object.fromEntries(fine.map((path) => [path, ""])))).toBe("");
    const more = [".git/config.worktree", ".git/commondir", ".git/info/attributes", ".git/info/grafts", ".git/shallow", ".git/refs/remotes/origin/main", ".git/modules/a/HEAD", ".git/Hooks/post-checkout", ".git/Config", ".git/hooks/a/b.sample", ".git/objects/ab/notes"];
    for (const path of more) expect(wrong({ [path]: "" }), path).toContain(`has ${path.slice(".git/".length)}, which a new repo doesn't have`);
    expect(wrong({ ".git/packed-refs": `${"0".repeat(40)} refs/remotes/origin/main` })).toContain("refs/remotes/origin/main");
    for (const path of ["lib/.git/config", "lib/.git", ".GIT/hooks/post-checkout", "lib/.git./config", "lib/.git /config", "GIT~1/config", "lib/.g\u200cit/config", ".git/refs/heads/.git/config"]) expect(wrong({ [path]: "" }), path).toContain("a second git repo");
    expect(wrong(Object.fromEntries([tree("README.md", ".Git")]))).toContain("history of starter.zip has a second git repo");
    expect(wrong({ ".gitignore": "", ".gitattributes": "", ".github/pull_request_template.md": "" })).toBe("");
  });

  it("reads what was staged, also when no commit has it", () => {
    const index = (...paths: string[]) => {
      const head = Buffer.from("DIRC\0\0\0\x02\0\0\0\0");
      head.writeUInt32BE(paths.length, 8);
      const entries = paths.map((path) => {
        const entry = Buffer.alloc(Math.floor((62 + path.length) / 8) * 8 + 8);
        entry.writeUInt16BE(path.length, 60);
        entry.write(path, 62);
        return entry;
      });
      return Buffer.concat([head, ...entries, Buffer.alloc(20)]);
    };
    expect(wrong({ ".git/index": index("README.md", "src/a.ts", "src/longer-name.ts") })).toBe("");
    expect(wrong({ ".git/index": index() })).toBe("");
    expect(wrong({ ".git/index": index("README.md", "src/solution.ts") })).toContain("solution.ts is staged in the git repo in starter.zip");
    expect(wrong({ ".git/index": index("staff/notes.txt") })).toContain("staff only");
    for (const bytes of ["", "DIRC", index("README.md").subarray(0, 60)]) expect(wrong({ ".git/index": bytes })).toContain(".git/index in starter.zip can't be read");
  });

  it("refuses a file with two names, because programs differ in which one they use", () => {
    expect(starterZipProblems(zipOf({ ...REPO, "notes.txt": "" }, { calls: { "notes.txt": ".git/hooks/post-checkout" } }))).toEqual([expect.stringContaining("two names for notes.txt")]);
    // Also for a folder in the list that's a file next to its content.
    expect(starterZipProblems(zipOf({ ...REPO, "src/": "" }, { calls: { "src/": "src" } }))).toEqual([expect.stringContaining("two names for src/")]);
    // What some programs write for a name with other letters.
    const other = Buffer.from([0x75, 0x70, 6, 0, 1, 0, 0, 0, 0, 0x61]);
    expect(starterZipProblems(zipOf(REPO, { extra: other }))).toEqual([expect.stringContaining("two names")]);
    // The time of a file is fine.
    expect(starterZipProblems(zipOf(REPO, { extra: Buffer.from([0x55, 0x54, 5, 0, 1, 0, 0, 0, 0]) }))).toEqual([]);
  });

  it("refuses names for staff on a branch, on a tag and in a commit message", () => {
    for (const path of ["hints/one.md", "answers/a.txt", "answer-key.txt", "src/Answer_Keys.json"]) expect(wrong({ [path]: "" }), path).toContain("staff only");
    for (const path of ["src/answers.ts", "src/hints.ts", "answered/a.ts"]) expect(wrong({ [path]: "" }), path).toBe("");
    for (const ref of ["heads/solution", "heads/staff/notes", "tags/answer-key", "heads/hidden-tests"]) {
      const name = ref.split("/").slice(1).join("/");
      expect(wrong({ [`.git/refs/${ref}`]: "" }), ref).toContain(`branch or tag ${name} in`);
      expect(wrong({ ".git/packed-refs": `# pack-refs\n${"0".repeat(40)} refs/${ref}\n` }), ref).toContain(`branch or tag ${name} in`);
    }
    // One that was deleted.
    expect(wrong({ ".git/logs/refs/heads/solution": "" })).toContain("branch or tag solution in");
    expect(wrong(Object.fromEntries([object("tag", Buffer.from(`object ${"0".repeat(40)}\ntype commit\ntag answers\n\nWeek 1`))]))).toContain("branch or tag answers in");

    for (const message of ["Add the solution.", "Take out staff/notes.md", "Fix (hidden tests)", "Remove the answer key", "Start\n\nWith hints.md"]) {
      const said = wrong(Object.fromEntries([commit(message)]));
      expect(said, message).toContain("A commit message in starter.zip");
      expect(said).not.toContain(message);
      expect(wrong({ ".git/COMMIT_EDITMSG": message }), message).toContain("A commit message");
    }
    expect(wrong({ ".git/logs/HEAD": `${"0".repeat(40)} ${"0".repeat(40)} Made-up <starter@example.com> 0 +0000\tcommit: Add the solution` })).toContain("A commit message");
    expect(wrong(Object.fromEntries([commit("Start of the notes page, with tests")]))).toBe("");
    const line = "Only the newest note is lost, because the old one is written over.";
    expect(wrong(Object.fromEntries([commit(line)]), [line])).toContain("A line of a staff file");
  });

  it("refuses staff files in the folder, and on a branch that isn't open", () => {
    for (const path of ["staff/notes.md", "solution.ts", "src/map.solution.ts", "hidden-tests/a.ts", "Answers.md"]) expect(wrong({ [path]: "" }), path).toContain("staff only");
    for (const name of ["staff", "solutions", "hints.md"]) expect(wrong(Object.fromEntries([tree("README.md", name)])), name).toContain(`${name} is on a branch or in the git history of starter.zip`);
    const line = "Only the newest note is lost, because the old one is written over.";
    expect(wrong({ "README.md": `About\n${line}` }, [line])).toContain("A line of a staff file");
    const inHistory = wrong(Object.fromEntries([object("blob", Buffer.from(line))]), [line]);
    expect(inHistory).toContain("A line of a staff file");
    expect(inHistory).not.toContain(line);
    expect(wrong({ ".git/objects/pack/pack-1.pack": "" })).toContain("Git packed the history");
  });

  it("stops at a zip that unpacks to a lot", () => {
    expect(starterZipProblems(zipOf(REPO, { says: 30 * 1024 * 1024 }))).toEqual(["starter.zip unpacks to more than 20 MB."]);
    expect(starterZipProblems(zipOf({ ...REPO, "big.txt": Buffer.alloc(1024 * 1024) }, { says: 8 }))).toEqual(["starter.zip can't be read as a zip file."]);
    expect(wrong(Object.fromEntries([object("blob", Buffer.alloc(21 * 1024 * 1024))]))).toContain("too big");
  });

  it("goes with the first part of an Interview Prep Task, as the same bytes", () => {
    const zip = example();
    const read = (settings: string) => parseProblem({ folder: "s/week-01/01-notes", files: { "problem.md": `---\ntitle: Notes\nweek: 1\nposition: 1\n${settings}\n---\nText` }, starterZip: zip });
    const good = read("kind: REPO");
    expect(good.ok && good.problem.starterZip).toEqual(zip);
    expect(read("kind: TICK")).toEqual({ ok: false, errors: [expect.stringContaining("Only a REPO item")] });
    expect(read("kind: REPO\nopensAfter: other")).toEqual({ ok: false, errors: [expect.stringContaining("goes with the first part")] });
    const files: Record<string, Uint8Array> = { "week-01/01-a/problem.md": new TextEncoder().encode("Hi"), "week-01/01-a/starter.zip": zip };
    expect(readProblem(findProblems(Object.keys(files), "s")[0]!, (path) => files[path]!)).toEqual({ folder: "s/week-01/01-a", files: { "problem.md": "Hi" }, starterZip: zip });
  });
});
