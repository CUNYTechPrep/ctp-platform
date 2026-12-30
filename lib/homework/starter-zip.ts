// Checks the starter code of an Interview Prep Task: a zip with a git repo in it. It's kept and downloaded byte for byte, so nothing here
// changes it. This only reads the names and the text in it, also of what's in the git history, because fellows get all of that.

import { crc32, inflateRawSync, inflateSync } from "node:zlib";

export const STARTER_ZIP = "starter.zip";
/** The row of a version holds it. */
export const MAX_STARTER_ZIP = 1024 * 1024;
/** Unpacked, and with every file of the git history unpacked too. A small zip can unpack to an endless one. */
const MAX_UNPACKED = 20 * 1024 * 1024;
const MAX_ENTRIES = 5_000;

/** What belongs to staff, by the name of a file, a folder, a branch or a tag. */
const FOR_STAFF = /^(?:staff|hints|answers)$|^(?:hints|facts|answers)\.md$|(?:^|[-_.])(?:solutions?|answer[-_. ]?keys?)(?:[-_.]|$)|hidden[-_. ]?tests?|tests?[-_. ]?hidden/i;
/** What never goes in a repo. */
const NOT_IN_A_REPO = /^node_modules$|^\.env(?!\.example$)/i;
/** What `git init` writes on its own. Anything else is from somebody's own settings, or git can't open the repo with it. */
const GIT_SETTING = /^\s*(?:\[core\]|repositoryformatversion\s*=\s*0|bare\s*=\s*false|(?:filemode|logallrefupdates|ignorecase|precomposeunicode|symlinks)\s*=\s*(?:true|false))?\s*$/i;
/** Everything that can be in the `.git` of a new repo, in exact case. Git does more with some of the others, on the computer of whoever opens it. */
const IN_GIT = /^(?:HEAD|ORIG_HEAD|COMMIT_EDITMSG|config|description|index|packed-refs|info\/exclude|hooks\/[a-z-]+\.sample|objects\/[0-9a-f]{2}\/[0-9a-f]{38}|logs\/HEAD|(?:logs\/)?refs\/heads\/.+|refs\/tags\/.+)$/;
/** What some computers take for a `.git` folder: in capitals, with a dot or a space after it, with invisible letters, or by its short name on Windows. */
const isGitFolder = (name: string) => /^(?:\.git|git~\d+)[. ]*$/i.test(name.replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g, ""));

class Refused extends Error {}
const NOT_A_ZIP = `${STARTER_ZIP} can't be read as a zip file.`;
const utf8 = new TextDecoder();

/** Whether a zip program can take another name for a file from the extra fields after it. */
function hasOtherName(extra: Buffer): boolean {
  for (let at = 0; at + 4 <= extra.length; at += 4 + extra.readUInt16LE(at + 2)) if (extra.readUInt16LE(at) === 0x7075) return true;
  return false;
}

/** Every file in it by its path, unpacked. Throws a Refused. */
function unpack(zip: Buffer): Map<string, Buffer> {
  // The end of the list of files, with nothing after it but its own comment. Programs differ in which one they use when there are two.
  let end = zip.length - 22;
  while (end >= 0 && !(zip.readUInt32LE(end) === 0x06054b50 && end + 22 + zip.readUInt16LE(end + 20) === zip.length)) end--;
  const mark = Buffer.from([0x50, 0x4b, 5, 6]);
  if (end < 0 || zip.indexOf(mark) !== end || zip.lastIndexOf(mark) !== end) throw new Refused(NOT_A_ZIP);
  const count = zip.readUInt16LE(end + 10);
  if (count === 0 || count > MAX_ENTRIES) throw new Refused(count === 0 ? NOT_A_ZIP : `${STARTER_ZIP} has more than ${MAX_ENTRIES.toLocaleString("en-US")} files.`);
  const files = new Map<string, Buffer>();
  let left = MAX_UNPACKED;
  let at = zip.readUInt32LE(end + 16);
  for (let index = 0; index < count; index++) {
    if (at + 46 > zip.length || zip.readUInt32LE(at) !== 0x02014b50) throw new Refused(NOT_A_ZIP);
    const [flags, method, packed, size] = [zip.readUInt16LE(at + 8), zip.readUInt16LE(at + 10), zip.readUInt32LE(at + 20), zip.readUInt32LE(at + 24)];
    const [nameLength, extra, comment] = [zip.readUInt16LE(at + 28), zip.readUInt16LE(at + 30), zip.readUInt16LE(at + 32)];
    const [kind, header] = [(zip.readUInt32LE(at + 38) >>> 28) & 0xf, zip.readUInt32LE(at + 42)];
    const sumAt = at + 16;
    const listed = zip.subarray(at + 46, at + 46 + nameLength);
    const name = utf8.decode(listed);
    const others = [zip.subarray(at + 46 + nameLength, at + 46 + nameLength + extra)];
    at += 46 + nameLength + extra + comment;
    if (name.startsWith("/") || /[\\:\0]/.test(name) || name.split("/").includes("..")) throw new Refused(`${STARTER_ZIP} has a file outside of its folder.`);
    if (header + 30 > zip.length || zip.readUInt32LE(header) !== 0x04034b50) throw new Refused(NOT_A_ZIP);
    // The name is in there twice, and programs differ in which one they use.
    const [ownLength, ownExtra] = [zip.readUInt16LE(header + 26), zip.readUInt16LE(header + 28)];
    others.push(zip.subarray(header + 30 + ownLength, header + 30 + ownLength + ownExtra));
    if (!listed.equals(zip.subarray(header + 30, header + 30 + ownLength)) || others.some(hasOtherName)) throw new Refused(`${STARTER_ZIP} has two names for ${name}. Zip the folder again, with plain letters in the names.`);
    // How it's packed is in there twice too.
    if (zip.readUInt16LE(header + 8) !== method || (zip.readUInt16LE(header + 6) & 1) !== (flags & 1)) throw new Refused(NOT_A_ZIP);
    if (kind === 0xa) throw new Refused(`${STARTER_ZIP} has a link to another file. Put the file itself in.`);
    if (name.endsWith("/")) continue;
    if (files.has(name)) throw new Refused(`${STARTER_ZIP} has ${name} twice.`);
    if (flags & 1 || (method !== 0 && method !== 8)) throw new Refused(NOT_A_ZIP);
    const from = header + 30 + ownLength + ownExtra;
    const bytes = zip.subarray(from, from + packed);
    left -= size;
    if (left < 0) throw new Refused(`${STARTER_ZIP} unpacks to more than ${MAX_UNPACKED / 1024 / 1024} MB.`);
    let content: Buffer;
    try {
      content = method === 0 ? bytes : inflateRawSync(bytes, { maxOutputLength: Math.max(size, 1) });
    } catch {
      throw new Refused(NOT_A_ZIP);
    }
    if (content.length !== size || crc32(content) !== zip.readUInt32LE(sumAt)) throw new Refused(NOT_A_ZIP);
    files.set(name, content);
  }
  return files;
}

type History = { /** Of every file and folder in any commit, on every branch. */ names: string[]; /** Of commits and tags. */ messages: string[]; tags: string[]; texts: string[]; /** The ids of the commits. */ commits: Set<string> };

/** Reads what git keeps, also what no branch has anymore. */
function readHistory(objects: Map<string, Buffer>): History {
  const history: History = { names: [], messages: [], tags: [], texts: [], commits: new Set() };
  let left = MAX_UNPACKED;
  for (const [id, packed] of objects) {
    let object: Buffer;
    try {
      object = inflateSync(packed, { maxOutputLength: Math.max(left, 1) });
    } catch {
      throw new Refused(`The git repo in ${STARTER_ZIP} is damaged or too big.`);
    }
    left -= object.length;
    const start = object.indexOf(0) + 1;
    const kind = object.subarray(0, start).toString("latin1").split(" ")[0];
    if (kind !== "tree") {
      const text = utf8.decode(object.subarray(start));
      history.texts.push(text);
      if (kind === "blob") continue;
      if (kind === "commit") history.commits.add(id);
      const [top = "", ...message] = text.split("\n\n");
      history.messages.push(message.join("\n\n"));
      history.tags.push(.../^tag (.+)$/m.exec(top)?.slice(1) ?? []);
      continue;
    }
    // "100644 name", a zero, and the 20 bytes of what it points at.
    for (let at = start; at < object.length; ) {
      const [space, zero] = [object.indexOf(0x20, at), object.indexOf(0, at)];
      if (space < 0 || zero < space) throw new Refused(`The git repo in ${STARTER_ZIP} is damaged or too big.`);
      history.names.push(utf8.decode(object.subarray(space + 1, zero)));
      at = zero + 21;
    }
  }
  return history;
}

/** The paths in `.git/index`: what was staged, also when no commit has it. Null when it can't be read. Git writes version 2, and 3 with a file that's only announced. */
function stagedIn(index: Buffer): string[] | null {
  if (index.length < 32 || index.toString("latin1", 0, 4) !== "DIRC" || ![2, 3].includes(index.readUInt32BE(4))) return null;
  const paths: string[] = [];
  const end = index.length - 20;
  let at = 12;
  for (let left = index.readUInt32BE(8); left > 0; left--) {
    if (at + 62 > end) return null;
    const flags = index.readUInt16BE(at + 60);
    const from = at + (flags & 0x4000 ? 64 : 62);
    const zero = index.indexOf(0, from);
    if (zero <= from || zero >= end) return null;
    paths.push(utf8.decode(index.subarray(from, zero)));
    // Each one is filled up with one to eight zeros.
    at += Math.floor((zero - at) / 8) * 8 + 8;
  }
  return paths;
}

/** The names of branches and tags, also of a branch that's gone and only in the log. */
function refsIn(files: Map<string, Buffer>, git: string): { refs: string[]; others: string[] } {
  const packed = [...(files.get(`${git}packed-refs`)?.toString() ?? "").matchAll(/^[0-9a-f]{40} (.+)$/gm)].map(([, ref]) => ref!);
  const loose = [...files.keys()].filter((path) => path.startsWith(git)).map((path) => path.slice(git.length).replace(/^logs\//, ""));
  const isRef = (ref: string) => /^refs\/(?:heads|tags)\/./.test(ref);
  return { refs: [...new Set([...packed, ...loose].filter(isRef).map((ref) => ref.split("/").slice(2).join("/")))], others: packed.filter((ref) => !isRef(ref)) };
}
const forStaff = (path: string) => path.split("/").some((name) => FOR_STAFF.test(name));
/** The same names in a sentence, without the punctuation around them. */
const saysForStaff = (message: string) => /hidden[-_. ]?tests?|tests?[-_. ]?hidden|answer[-_. ]?keys?/i.test(message) || message.split(/\s+/).some((word) => forStaff(word.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "")));

/** What's wrong with it, or nothing. `secrets` are lines that only staff may read. An error names a file and never quotes a line. */
export function starterZipProblems(zip: Uint8Array, secrets: readonly string[] = []): string[] {
  if (zip.length > MAX_STARTER_ZIP) return [`${STARTER_ZIP} can be ${MAX_STARTER_ZIP / 1024 / 1024} MB at most.`];
  try {
    const files = unpack(Buffer.from(zip.buffer, zip.byteOffset, zip.byteLength));
    const paths = [...files.keys()];
    // At the top, or in the one folder that everything is in.
    const head = paths.find((path) => /^(?:[^/]+\/)?\.git\/HEAD$/.test(path));
    if (!head) return [`${STARTER_ZIP} has no git repo in it. Its .git folder has to be in there, at the top or in one folder with everything else.`];
    const top = head.slice(0, -".git/HEAD".length);
    const git = `${top}.git/`;
    const errors: string[] = [];
    if (paths.some((path) => !path.startsWith(top))) errors.push(`${STARTER_ZIP} has files next to the folder with the git repo.`);
    const history = readHistory(new Map([...files].flatMap(([path, bytes]) => (path.startsWith(git) && /^objects\/[0-9a-f]{2}\/[0-9a-f]+$/.test(path.slice(git.length)) ? [[path.slice(git.length + "objects/".length).replace("/", ""), bytes] as const] : []))));
    const main = files.get(`${git}refs/heads/main`)?.toString().trim() ?? /^([0-9a-f]{40}) refs\/heads\/main$/m.exec(files.get(`${git}packed-refs`)?.toString() ?? "")?.[1] ?? "";
    if (files.get(head)!.toString().trim() !== "ref: refs/heads/main" || !history.commits.has(main)) errors.push(`The git repo in ${STARTER_ZIP} has to have main open, with a commit on it.`);
    // Packed objects can't be looked through here, and a new repo has none.
    if (paths.some((path) => path.startsWith(`${git}objects/pack/`) || path.startsWith(`${git}objects/info/`))) errors.push(`Git packed the history in ${STARTER_ZIP}, so it can't be checked. Make the repo new, and zip it before you run git gc.`);
    if (paths.some((path) => path.startsWith(`${git}hooks/`) && !path.endsWith(".sample"))) errors.push(`The git repo in ${STARTER_ZIP} has a hook, which would run on a fellow's computer. Take it out.`);
    const second = paths.find((path) => path.slice(path.startsWith(git) ? git.length : 0).split("/").some(isGitFolder));
    if (second) errors.push(`${STARTER_ZIP} has a second git repo in it, at ${second}. Take it out.`);
    if (!(files.get(`${git}config`)?.toString() ?? "").split(/\r?\n/).every((line) => GIT_SETTING.test(line))) errors.push(`.git/config in ${STARTER_ZIP} has more than git init writes, such as a remote or a name. Take that out.`);

    const { refs, others } = refsIn(files, git);
    // The hooks and what git packed have their own words above.
    const extra = [...paths.filter((path) => path.startsWith(git)).map((path) => path.slice(git.length)).filter((path) => !IN_GIT.test(path) && !/^(?:hooks\/(?!.*\.sample$)|objects\/(?:pack|info)\/)/.test(path)), ...others];
    if (extra.length > 0) errors.push(`.git in ${STARTER_ZIP} has ${extra.slice(0, 3).join(", ")}${extra.length > 3 ? " and more" : ""}, which a new repo doesn't have. Take that out.`);

    const own = paths.filter((path) => !path.startsWith(git));
    if (history.names.length === 0 || own.length === 0) errors.push(`The repo in ${STARTER_ZIP} is empty.`);
    const index = files.get(`${git}index`);
    const staged = index ? stagedIn(index) : [];
    if (!staged) errors.push(`.git/index in ${STARTER_ZIP} can't be read. Run git update-index --index-version 2 in the repo, or make it new, and zip it again.`);
    const inFiles = new Set(own.flatMap((path) => path.slice(top.length).split("/")));
    for (const [names, where] of [[inFiles, "is"], [new Set(history.names.filter((name) => !inFiles.has(name))), "is on a branch or in the git history"], [new Set((staged ?? []).flatMap((path) => path.split("/")).filter((name) => !inFiles.has(name) && !history.names.includes(name))), "is staged in the git repo"]] as const) {
      for (const name of names) {
        if (FOR_STAFF.test(name)) errors.push(`${name} ${where} in ${STARTER_ZIP}, and it looks like something for staff only.`.replace("history in", "history of"));
        else if (NOT_IN_A_REPO.test(name)) errors.push(`${name} ${where} in ${STARTER_ZIP}. Leave it out.`.replace("history in", "history of"));
      }
    }
    if (history.names.some(isGitFolder)) errors.push(`The history of ${STARTER_ZIP} has a second git repo in it. Make the repo new, without it.`);
    for (const ref of new Set([...refs, ...history.tags])) if (forStaff(ref)) errors.push(`The name of the branch or tag ${ref} in ${STARTER_ZIP} looks like something for staff only.`);
    // The log has the messages of commits that are gone. They come after a tab there.
    const logs = paths.filter((path) => path.startsWith(`${git}logs/`)).flatMap((path) => files.get(path)!.toString().split("\n").map((line) => line.split("\t").slice(1).join("\t")));
    if ([...history.messages, ...logs, files.get(`${git}COMMIT_EDITMSG`)?.toString() ?? ""].some(saysForStaff)) errors.push(`A commit message in ${STARTER_ZIP} names something that looks like it's for staff only. Make the repo new, with other words.`);
    const texts = [...paths.filter((path) => !path.startsWith(`${git}objects/`)).map((path) => files.get(path)!.toString()), ...history.texts];
    if (secrets.some((line) => texts.some((text) => text.includes(line)))) errors.push(`A line of a staff file is repeated in ${STARTER_ZIP}.`);
    return errors;
  } catch (error) {
    if (error instanceof Refused) return [error.message];
    throw error;
  }
}
