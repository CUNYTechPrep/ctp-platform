// A log of a fellow's session with a coding agent, made ready in their browser:
// only what was said, without passwords and keys, and short enough to read. The
// fellow sees the result and can cut more before any of it is sent. The server
// hides secrets once more. No server code, so the page can use it.

export const MAX_LOG_CHARS = 40_000;
/** Fewer than this and there's nothing to look for. */
export const MIN_LOG_CHARS = 200;
const MAX_FELLOW_TURN = 2_000;
const MAX_AGENT_TURN = 600;
/** Bigger files are more than a page should read. */
export const MAX_FILE_BYTES = 30_000_000;

const HIDDEN = "[hidden]";

// Wide on purpose. A name hidden by mistake costs nothing, and a key that gets through can.
// What is hidden already stays as it is, because the server does this once more. When
// only the front of a value was, the rest of it goes too.
// Each one reads a long word once, not again from every letter, because a file can be big.
const SECRETS: [RegExp, string][] = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g, HIDDEN],
  // Keys that start in a way everyone knows, and signed tokens.
  [/\b(?:sk-[\w-]{16,}|gh[pousr]_\w{20,}|github_pat_\w{20,}|glpat-[\w-]{16,}|xox[a-z]-[\w-]{10,}|(?:AKIA|ASIA)[A-Z0-9]{16}|AIza[\w-]{30,}|npm_\w{30,}|hf_\w{20,}|npg_\w{8,}|napi_\w{20,}|whsec_\w{16,}|[rs]k_(?:live|test)_\w{10,}|(?:(?<![\w-])eyJ[\w-]{8,}|eyJ[\w-]{8,1000})\.[\w-]{8,}\.[\w-]*)/g, HIDDEN],
  // postgres://name:password@host
  [/(?<![a-z0-9+.-])([a-z][a-z0-9+.-]*:\/\/)[^\s/:@]*:[^\s/@]+@/gi, `$1${HIDDEN}@`],
  [/\b(Bearer|Basic)\s+[\w.~+/=-]{12,}/g, `$1 ${HIDDEN}`],
  // curl -u name:password, and a key with nothing after the colon or before it. Not the "-status: open" of a removed line.
  [/(?<=[ \t]|\\\n)(-[a-zA-Z]{0,8}[uU]|--(?:proxy-)?user(?=[ \t=]))([ \t]*(?:=[ \t]*)?)(?:"[^"\n:]*:[^"\n]*"|'[^'\n:]*:[^'\n]*'|[^\s"':]{0,200}:(?=\S)(?:"[^"\n]*"|'[^'\n]*'|[^\s"'])*|[^\s"':]{1,200}:)/g, `$1$2${HIDDEN}`],
  // The same where the pasted part starts at the option, or it's in a code span. There a line can also be one removed from a file: "-ul:hover {".
  [/(?<=^|[`"'(])(-[a-zA-Z]{0,8}[uU](?=[ \t="'])|-u(?!l[:. ])|--(?:proxy-)?user(?=[ \t=]))([ \t]*(?:=[ \t]*)?)(?:"[^"\n:]*:[^"\n]*"|'[^'\n:]*:[^'\n]*'|[^\s"'`:]{0,200}:(?=[^\s`])(?:"[^"\n]*"|'[^'\n]*'|[^\s"'`])*|(?<=[ \t=])[^\s"'`:]{1,200}:(?=`|[ \t]*$))/gm, `$1$2${HIDDEN}`],
  // "TOKEN=abc, and the password is:" with the value on the next line. Before the rule for a whole line, which takes the words that give it away.
  // A next line with a name of its own waits for the rules below.
  [/((?:(?:api|access|secret|private|auth|client|signing|encryption)[ _-]?key|secret|token|passw(?:or)?d|passcode|credentials?|connection[ _-]?string)["']?[ \t]*(?::|={1,3}>?|\bis\b(?:[ \t]*:)?)[ \t]*\r?\n\s*)(?!(?:You|Agent): |(?:(?:export|set|env|arg)[ \t]+)?[\w-]+["']?[ \t]*[:=])(?:\[hidden\](?![\w.~+/=!@#$%^&*-])|"[^"\n]*"|'[^'\n]*'|[^\s,;]+)/gi, `$1${HIDDEN}`],
  // Lines of an .env file, also in a diff or a quote, or with a line number in front.
  [/^([ \t]*(?:\d{1,6}[ \t:|→>$+-]+|[+>$|-][ \t+>$|-]*)?(?:(?:export|set|ENV|ARG)[ \t]+)?[A-Z][A-Z0-9_]{2,}[ \t]*=[ \t]*)\S.*$/gm, `$1${HIDDEN}`],
  // OPENAI_KEY: or DB_PASS= anywhere in a line. The first look finds the word, so a long name is only read once.
  [/(\b(?=[A-Z0-9_]*_(?:KEY|PASS|PWD|PW|PASSPHRASE|SECRET|TOKEN|DSN|CREDS?)(?:_|\b))[A-Z][A-Z0-9_]*["']?[ \t]*(?::|={1,3}>?)[ \t]*)(?:\[hidden\](?![\w.~+/=!@#$%^&*-])|"[^"\n]*"|'[^'\n]*'|`[^`\n]*`|[^\s,;]+)/g, `$1${HIDDEN}`],
  // { user: "maya", pass: "…" }. Without quotes it's "tests pass: nice".
  [/(\bpass["']?[ \t]*[:=][ \t]*)(?:"[^"\n]+"|'[^'\n]+')/g, `$1${HIDDEN}`],
  // db_pass and dbPass always. stripe_key and stripeKey only when the value looks like a key, because sortKey is a word too.
  // The looks for a digit and a letter stop at "=", so a long row of them is read once.
  [/(\b(?:(?=\w*(?:_pass|_pwd|_pw|[a-z]Pass|[a-z]Pwd)\b)\w+|pwd|passphrase)["']?[ \t]*(?::|={1,3}>?)[ \t]*)(?:\[hidden\](?![\w.~+/=!@#$%^&*-])|"[^"\n]*"|'[^'\n]*'|`[^`\n]*`|[^\s,;]+)/g, `$1${HIDDEN}`],
  [/(\b(?=\w*(?:_key|[a-z]Key)\b)\w+["']?[ \t]*(?::|={1,3}>?)[ \t]*)(["'`]?)(?=[\w./+-]*\d)(?=[\w./+-]*[a-zA-Z])[\w./+=-]{12,}\2/g, `$1${HIDDEN}`],
  // The value can be on the next line. Who speaks next isn't one.
  [/((?:api|access|secret|private|auth|client|signing|encryption)[ _-]?key|secret|token|passw(?:or)?d|passcode|credentials?|connection[ _-]?string)(["']?\s*(?::|={1,3}>?|\bis\b(?!\s*:)|\bis\s*:)\s*)(?!(?<=\n)(?:You|Agent): )(?:\[hidden\](?![\w.~+/=!@#$%^&*-])|"[^"\n]*"|'[^'\n]*'|[^\s,;]+)/gi, `$1$2${HIDDEN}`],
  // Anything long with letters and numbers mixed.
  [/\b(?=\w*\d)(?=\w*[a-zA-Z])\w{32,}/g, HIDDEN],
  [/(?<![\w.+-])[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, "[email]"],
  // Their name is often in the path of their home folder.
  [/(\/(?:Users|home)\/|\\Users\\)[^/\\\s]+/g, "$1me"],
];

/** Hides what looks like a key, a password or an email address. It can't know them all, so the page says to check. */
export const hideSecrets = (text: string) => SECRETS.reduce((left, [pattern, shown]) => left.replace(pattern, shown), text);

/** How many keys and passwords are hidden in a text. */
export const hiddenIn = (text: string) => text.split(HIDDEN).length - 1;

type Turn = { theirs: boolean; text: string };

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;

function parse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** The entries of a session file: one on each line, or all of them in one list. */
function entriesOf(raw: string): unknown[] {
  // What we made from a file before, which can have a line of JSON in it.
  if (/^\s*(?:You|Agent): /.test(raw)) return [];
  const whole = parse(raw);
  if (Array.isArray(whole)) return whole;
  if (isRecord(whole) && Array.isArray(whole.messages)) return whole.messages;
  return raw.split(/\r?\n/).flatMap((line) => (line.trimStart().startsWith("{") ? [parse(line)] : []));
}

/** A file made for programs, however it's spaced. */
const LOOKS_LIKE_JSON = /^\s*(?:\{\s*["}]|\[\s*[[{"\]])/;

/** What the tool adds around their words, or sends in their name. Some of it has an id in the tag. */
const ADDED_BY_THE_TOOL = [
  /<(system-reminder|task-notification|agent-message|command-[\w-]+|local-command-[\w-]+)(?:\s[^>]*)?>[\s\S]*?<\/\1(?:\s[^>]*)?>/g,
  /^\[(?:Request interrupted by user|Image: )[^\]\n]*\][ \t]*$/gm,
];

/** Who a message came from, when the file says so. Notices and other agents write as the user too. */
const fromSomeoneElse = (origin: unknown) => isRecord(origin) && typeof origin.kind === "string" && origin.kind !== "human";

/** The part of an entry that has who said it and what. */
function saidIn(entry: Record<string, unknown>): { role: unknown; content: unknown } | undefined {
  // OpenCode's export has who under "info", and what under "parts". It writes some of those itself.
  if (isRecord(entry.info) && Array.isArray(entry.parts)) return { role: entry.info.role, content: entry.parts.filter((part: unknown) => isRecord(part) && part.synthetic !== true && part.ignored !== true) };
  // Claude Code keeps what they type while the agent works on its own, as an attachment.
  const waiting = entry.attachment;
  if (isRecord(waiting)) return waiting.type === "queued_command" && waiting.commandMode === "prompt" && !fromSomeoneElse(waiting.origin) ? { role: "user", content: waiting.prompt } : undefined;
  // It puts the rest under "message". Entries of other types there are copies of what it sent to the model.
  if (isRecord(entry.message) && typeof entry.type === "string" && entry.type !== "user" && entry.type !== "assistant" && entry.type !== "message") return undefined;
  // Codex puts it under "payload".
  const said = [entry.message, entry.payload, entry].find((part): part is Record<string, unknown> => isRecord(part) && (part.role === "user" || part.role === "assistant"));
  return said && { role: said.role, content: said.content };
}

/** What someone said in one entry of a session file. Files that a tool read, what commands printed, notices nobody typed, and the agent's own summary of a long session stay out. */
function readTurn(entry: unknown): Turn | null {
  if (!isRecord(entry) || entry.isMeta === true || entry.isSidechain === true || entry.isCompactSummary === true || fromSomeoneElse(entry.origin)) return null;
  const said = saidIn(entry);
  if (!said) return null;
  const parts = typeof said.content === "string" ? [{ type: "text", text: said.content }] : Array.isArray(said.content) ? said.content : [];
  const all = parts
    .flatMap((part: unknown) => (isRecord(part) && (part.type === "text" || part.type === "input_text" || part.type === "output_text") && typeof part.text === "string" ? [part.text] : []))
    .join("\n");
  if (said.role !== "user" && said.role !== "assistant") return null;
  const theirs = said.role === "user";
  const text = (theirs ? ADDED_BY_THE_TOOL.reduce((left, added) => left.replace(added, ""), all) : all).trim();
  return text ? { theirs, text } : null;
}

/** What Claude Code's /export writes, and what a copy from its window has: each turn starts at the edge, and the rest of it is two spaces in. */
const FELLOW_MARK = /^[❯>] /;
const AGENT_MARK = /^[●⏺] /;
/** What a command printed, or a line on what it did. */
const TOOL_OUTPUT = /^\s*⎿/;
const TOOL_LINE = /^\s*⎿|\(ctrl\+\w to expand\)\s*$/;
/** It breaks lines at 80, also in the middle of a long key. Those go back together, or half a key wouldn't look like one. */
const BROKEN = /^(?=.{74})(?:.*\s)?\S{16,}$/;

/**
 * The next line, when it stays on its own. Its first word can be the end of a key from the line before, so that goes,
 * unless it's part of a secret itself. The rest is hidden before that, because the word can be what gives it away. A private key goes on over more lines, so it stays whole for later.
 */
function onItsOwn(line: string): string {
  const hidden = hideSecrets(line);
  const first = (text: string) => /\S+/.exec(text)?.[0];
  return first(hidden) !== first(line) || line.includes("-----BEGIN") ? line : hidden.replace(/\S+/, HIDDEN);
}

/**
 * Puts a line after one that may be broken. A secret can stop looking like one next to the end of another line, so if either has one, they stay
 * apart. Then the words where they meet are hidden, because they can be two parts of a key. No turn is long enough to show what's in a longer line.
 */
function rejoin(before: string, line: string): string[] {
  const apart = before.length > MAX_FELLOW_TURN || hideSecrets(line) !== line || /\[hidden\]\S*$/.test(hideSecrets(before));
  return apart ? [before.replace(/\S+$/, HIDDEN), onItsOwn(line)] : [before + line.trimStart()];
}

function exportedTurns(raw: string): Turn[] {
  const lines = raw.split(/\r?\n/).map((line) => line.trimEnd());
  if (!lines.some((line) => FELLOW_MARK.test(line)) || !lines.some((line) => AGENT_MARK.test(line)) || /^\s*(?:You|Agent): /.test(raw)) return [];
  const blocks: { theirs: boolean | null; lines: string[] }[] = [];
  let broken = false;
  for (const line of lines) {
    const block = blocks.at(-1);
    if (/^\S/.test(line)) blocks.push({ theirs: FELLOW_MARK.test(line) ? true : AGENT_MARK.test(line) ? false : null, lines: [line.slice(2)] });
    else if (block && broken && line.trim() && !TOOL_OUTPUT.test(line)) block.lines.push(...rejoin(block.lines.pop()!, line.replace(/^ {2}/, "")));
    else block?.lines.push(line.replace(/^ {2}/, ""));
    broken = BROKEN.test(line);
  }
  return blocks.flatMap(({ theirs, lines: all }) => {
    if (theirs === null) return [];
    // In an agent's turn, a tool's part goes from the start of its paragraph to the end. In a tool's own turn that's everything.
    // Under what the fellow typed, it's only from the line with the mark, like for a file they named with @.
    const tool = all.findIndex((line, at) => (theirs ? at > 0 && TOOL_OUTPUT.test(line) : TOOL_LINE.test(line)));
    const said = tool < 0 ? all : all.slice(0, theirs ? tool : all.lastIndexOf("", tool) + 1);
    const text = said.join("\n").trim();
    return text ? [{ theirs, text }] : [];
  });
}

/** The text of a file. PowerShell on Windows saves in UTF-16. */
export function decodeFile(bytes: Uint8Array): string {
  const [first, second] = bytes;
  return new TextDecoder(first === 0xff && second === 0xfe ? "utf-16le" : first === 0xfe && second === 0xff ? "utf-16be" : "utf-8").decode(bytes);
}

const cut = (text: string, max: number) => (text.length > max ? `${text.slice(0, max)}…` : text);

/**
 * Where the first whole turn starts, or -1 when the log doesn't say who said what. Cutting the front off can leave the
 * rest of one turn before it. With more than that, "You: " is only a line in something they pasted.
 */
export function firstTurn(log: string): number {
  const at = log.search(/^(?:You|Agent): /m);
  return at <= MAX_FELLOW_TURN + 1 ? at : -1;
}

/** Only the end when it's too long, from the start of a turn or a line. */
function lastPart(text: string): string {
  if (text.length <= MAX_LOG_CHARS) return text;
  const end = text.slice(-MAX_LOG_CHARS);
  const turn = firstTurn(end);
  return end.slice(turn >= 0 ? turn : end.indexOf("\n") + 1);
}

/** One turn on the log. A line in it that starts with "You: " gets a space in front, so it doesn't read as a turn of its own. */
const turnText = ({ theirs, text }: Turn) => `${theirs ? "You" : "Agent"}: ${cut(hideSecrets(text), theirs ? MAX_FELLOW_TURN : MAX_AGENT_TURN).replace(/\n(?=(?:You|Agent): )/g, "\n ")}`;

/** What would be sent. `shortened` says that the start is left out. */
export function prepareLog(raw: string): { text: string; shortened: boolean } {
  // The export first, because someone can talk about JSON in it, or a tool can print some.
  const exported = exportedTurns(raw);
  const turns = exported.length > 0 ? exported : entriesOf(raw).flatMap((entry) => readTurn(entry) ?? []);
  // Secrets first, so a cut can't leave half of one behind.
  const said = turns.length > 0 ? turns.map(turnText).join("\n\n") : LOOKS_LIKE_JSON.test(raw) ? "" : raw.trim();
  // A session file where nothing was said, or a kind we can't read, gives nothing. It could be all tool output.
  const hidden = hideSecrets(said);
  return { text: lastPart(hidden).trim(), shortened: hidden.length > MAX_LOG_CHARS };
}

/** `turns` is a short exchange from the log, the way it goes in their entry. */
export type Moment = { turns: string; why: string };
/** `moments` is empty when nothing stood out, and `advice` is there either way. */
export type LogAdvice = { moments: Moment[]; advice: string; written: boolean };

/** Shown when Haiku is out, and good to know anyway. */
export const LOOK_FOR = [
  "You noticed something wrong before it went out.",
  "You asked again, and said exactly what you wanted and how you'd check it.",
  "You said no to a change that nobody needed.",
  "You checked that a test fails when the feature breaks.",
  "You wrote it yourself, because that was faster or clearer.",
];
