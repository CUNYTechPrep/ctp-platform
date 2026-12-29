// Checks the starter code of a small task: a zip with a git repo in it. It's kept and downloaded byte for byte, so nothing here
// changes it. This only reads the names and the text in it, also of what's in the git history, because fellows get all of that.

import { inflateRawSync, inflateSync } from "node:zlib";

export const STARTER_ZIP = "starter.zip";
/** The row of a version holds it. */
export const MAX_STARTER_ZIP = 1024 * 1024;
/** Unpacked, and with every file of the git history unpacked too. A small zip can unpack to an endless one. */
const MAX_UNPACKED = 20 * 1024 * 1024;
const MAX_ENTRIES = 5_000;

/** What belongs to staff, by the name of a file or a folder. */
const FOR_STAFF = /^staff$|^(?:hints|facts|answers)\.md$|(?:^|[-_.])solutions?(?:[-_.]|$)|hidden[-_. ]?tests?|tests?[-_. ]?hidden/i;
/** What never goes in a repo. */
const NOT_IN_A_REPO = /^node_modules$|^\.env(?!\.example$)/i;
/** What `git init` writes on its own. Anything else is from somebody's own settings. */
const GIT_SETTING = /^\s*(?:\[core\]|(?:repositoryformatversion|filemode|bare|logallrefupdates|ignorecase|precomposeunicode|symlinks)\s*=.*)?\s*$/i;

class Refused extends Error {}
const NOT_A_ZIP = `${STARTER_ZIP} can't be read as a zip file.`;
const utf8 = new TextDecoder();

/** Every file in it by its path, unpacked. Throws a Refused. */
function unpack(zip: Buffer): Map<string, Buffer> {
  // The end of the list of files, which can have a short comment after it.
  const end = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]));
  if (end < 0 || end + 22 > zip.length) throw new Refused(NOT_A_ZIP);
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
    const name = utf8.decode(zip.subarray(at + 46, at + 46 + nameLength));
    at += 46 + nameLength + extra + comment;
    if (name.startsWith("/") || /[\\:\0]/.test(name) || name.split("/").includes("..")) throw new Refused(`${STARTER_ZIP} has a file outside of its folder.`);
    if (kind === 0xa) throw new Refused(`${STARTER_ZIP} has a link to another file. Put the file itself in.`);
    if (name.endsWith("/")) continue;
    if (files.has(name)) throw new Refused(`${STARTER_ZIP} has ${name} twice.`);
    if (flags & 1 || (method !== 0 && method !== 8) || header + 30 > zip.length || zip.readUInt32LE(header) !== 0x04034b50) throw new Refused(NOT_A_ZIP);
    const from = header + 30 + zip.readUInt16LE(header + 26) + zip.readUInt16LE(header + 28);
    const bytes = zip.subarray(from, from + packed);
    left -= size;
    if (left < 0) throw new Refused(`${STARTER_ZIP} unpacks to more than ${MAX_UNPACKED / 1024 / 1024} MB.`);
    let content: Buffer;
    try {
      content = method === 0 ? bytes : inflateRawSync(bytes, { maxOutputLength: Math.max(size, 1) });
    } catch {
      throw new Refused(NOT_A_ZIP);
    }
    if (content.length !== size) throw new Refused(NOT_A_ZIP);
    files.set(name, content);
  }
  return files;
}

type History = { /** Of every file and folder in any commit, on every branch. */ names: string[]; texts: string[] };

/** Reads what git keeps, also what no branch has anymore. */
function readHistory(objects: Buffer[]): History {
  const history: History = { names: [], texts: [] };
  let left = MAX_UNPACKED;
  for (const packed of objects) {
    let object: Buffer;
    try {
      object = inflateSync(packed, { maxOutputLength: Math.max(left, 1) });
    } catch {
      throw new Refused(`The git repo in ${STARTER_ZIP} is damaged or too big.`);
    }
    left -= object.length;
    const start = object.indexOf(0) + 1;
    const kind = object.subarray(0, start).toString("latin1").split(" ")[0];
    if (kind === "blob") history.texts.push(utf8.decode(object.subarray(start)));
    if (kind !== "tree") continue;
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
    if (files.get(head)!.toString().trim() !== "ref: refs/heads/main" || !(files.has(`${git}refs/heads/main`) || / refs\/heads\/main$/m.test(files.get(`${git}packed-refs`)?.toString() ?? ""))) errors.push(`The git repo in ${STARTER_ZIP} has to have main open, with a commit on it.`);
    // Packed objects can't be looked through here, and a new repo has none.
    if (paths.some((path) => path.startsWith(`${git}objects/pack/`) || path.startsWith(`${git}objects/info/`))) errors.push(`Git packed the history in ${STARTER_ZIP}, so it can't be checked. Make the repo new, and zip it before you run git gc.`);
    if (paths.some((path) => path.startsWith(`${git}hooks/`) && !path.endsWith(".sample"))) errors.push(`The git repo in ${STARTER_ZIP} has a hook, which would run on a fellow's computer. Take it out.`);
    if (!(files.get(`${git}config`)?.toString() ?? "").split(/\r?\n/).every((line) => GIT_SETTING.test(line))) errors.push(`.git/config in ${STARTER_ZIP} has more than git init writes, such as a remote or a name. Take that out.`);

    const own = paths.filter((path) => !path.startsWith(git));
    const history = readHistory([...files].flatMap(([path, bytes]) => (path.startsWith(git) && /^objects\/[0-9a-f]{2}\/[0-9a-f]+$/.test(path.slice(git.length)) ? [bytes] : [])));
    if (history.names.length === 0 || own.length === 0) errors.push(`The repo in ${STARTER_ZIP} is empty.`);
    const inFiles = new Set(own.flatMap((path) => path.slice(top.length).split("/")));
    for (const [names, where] of [[inFiles, "is"], [new Set(history.names.filter((name) => !inFiles.has(name))), "is on a branch or in the git history"]] as const) {
      for (const name of names) {
        if (FOR_STAFF.test(name)) errors.push(`${name} ${where} in ${STARTER_ZIP}, and it looks like something for staff only.`.replace("history in", "history of"));
        else if (NOT_IN_A_REPO.test(name)) errors.push(`${name} ${where} in ${STARTER_ZIP}. Leave it out.`.replace("history in", "history of"));
      }
    }
    const texts = [...own.map((path) => files.get(path)!.toString()), ...history.texts];
    if (secrets.some((line) => texts.some((text) => text.includes(line)))) errors.push(`A line of a staff file is repeated in ${STARTER_ZIP}.`);
    return errors;
  } catch (error) {
    if (error instanceof Refused) return [error.message];
    throw error;
  }
}
