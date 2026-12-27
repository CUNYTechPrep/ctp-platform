// Says in plain words what the check found (docs/protected-code.md).

/** Where a finding goes in the list, and how it's said. `what` and `text` come from the PR, so they only go in as code. */
const PARTS = [
  { title: "Checks it takes out or changes", kinds: ["check", "early"] },
  { title: "Routes and pages with no check of who's asking", kinds: ["open"] },
  { title: "Protected code it starts to use", kinds: ["use", "address"] },
  { title: "Functions that pass protected code on. A new call of one needs a review too, until the list has it as open", kinds: ["wrapper"] },
  { title: "Tables and fields with private data, or that only some code may change", kinds: ["table"] },
  { title: "Marks it takes off in the schema", kinds: ["mark"] },
  { title: "Logs that could get private data", kinds: ["log"] },
  { title: "Things that go around the list", kinds: ["around"] },
  { title: "Protected files it changes", kinds: ["file"] },
];
const AT_MOST = 25;

/** Code in Markdown, whatever is in it. */
export const code = (text, most = 120) => {
  const line = String(text).replace(/\s+/g, " ").trim();
  const short = line.length > most ? `${line.slice(0, most - 1)}…` : line;
  return `\`${short.replaceAll("`", "'")}\``;
};
/** Undoes the spaces that textOf() puts between the pieces of code. */
const tidy = (text) => text.replace(/ ?\. ?/g, ".").replace(/ \?\.\s?/g, "?.").replace(/ ([,;)\]])/g, "$1").replace(/([([!]) /g, "$1").replace(/(\w) \(/g, "$1(").replace(/\b(if|return|await)\(/g, "$1 (");

const CHANGES_SCHEMA = /\b(create|alter|drop|truncate|grant|revoke)\s+(or\s+replace\s+|unique\s+|materialized\s+)*(table|index|view|type|schema|policy|trigger|function|role|database|extension|sequence|column|select|insert|update|delete|all|usage)\b/i;
const AROUND = {
  settings: ({ what }) => `reads settings and secrets through ${code(what)}, and not with the helpers in ${code("lib/")}`,
  sends: ({ text }) => `sends a message itself: ${code(tidy(text))}`,
  outside: ({ text }) => `calls an address that isn't one of our own, or isn't written out: ${code(tidy(text))}`,
  sql: ({ text }) => `runs its own SQL${CHANGES_SCHEMA.test(text) ? ", which changes the database's schema" : ""}: ${code(tidy(text))}`,
  client: ({ text }) => `makes a database client of its own, or changes what one leaves out: ${code(tidy(text))}`,
  text: ({ text }) => `runs text as code: ${code(tidy(text))}`,
  html: ({ text }) => `puts HTML or a script on the page by hand: ${code(tidy(text))}`,
  machine: ({ what }) => `uses ${code(what)}, which can reach files, programs or the network`,
  package: ({ what }) => `uses the package ${code(what)} directly`,
  load: ({ text }) => `loads code by a name that isn't written out: ${code(tidy(text))}`,
  hidden: ({ text }) => `hides which part it uses: ${code(tidy(text))}`,
  test: ({ what }) => `uses the test file ${code(what)}, and tests aren't checked`,
  "sign-in": ({ text }) => `talks to the sign-in library directly: ${code(tidy(text))}`,
  link: () => "is a link to another file, so what's in it can't be checked",
  public: () => "is a file in `public/` that a browser could run",
  place: ({ what }) => `answers at ${code(what)}, which is a protected address`,
};
const LOG = {
  console: ({ text }) => `writes to the log by itself, and not with ${code("logError")}: ${code(tidy(text))}`,
  field: ({ what, text }) => `puts ${code(what)} in a log: ${code(tidy(text))}`,
  error: ({ what, text }) => `puts ${what ? code(what) : "a text that isn't written out in the code"} in an error, and Cloudflare can keep the whole text of one: ${code(tidy(text))}`,
  hides: ({ text }) => `hides from the types what goes in a log: ${code(tidy(text))}`,
};
const SAID = {
  file: () => "",
  use: ({ what, from, changed, through }) => `${changed ? "changes how it uses" : "uses"} ${what === "*" ? "everything" : code(what)} from ${code(from)}${through ? `, which reaches ${code(through)}` : ""}`,
  wrapper: ({ name, through, changed }) => `${changed ? "changes what" : "adds"} ${code(name)}${changed ? " does" : ""}, which reaches ${code(through)}`,
  mark: ({ what, was, now }) => `${code(what)} was ${code(was)}, and now ${now ? code(now) : "has no mark"}`,
  address: ({ what }) => `calls ${code(what)}`,
  table: ({ what, access, changed }) => `${access === "read" ? "reads" : "changes"} ${code(what)}${changed ? " in another way" : ""}`,
  check: ({ was, now, name }) => (now === null ? `no longer asks ${code(tidy(was))}${was.includes(name) ? "" : ` (from ${code(name)})`}` : `asked ${code(tidy(was))}, and now ${code(tidy(now))}`),
  early: ({ name, text }) => `does this before ${code(name)}: ${code(tidy(text))}`,
  open: ({ what, name }) => (what === "page" ? "shows data from the database, and nothing asks who's looking" : what === "action" ? `${code(name)} can be called by anyone` : `${code(name)} answers anyone`),
  around: (finding) => AROUND[finding.how](finding),
  log: (finding) => LOG[finding.how](finding),
};

/** One line for each finding, in the order of the parts. */
export function sections(findings, place = ({ path, line }) => code(line ? `${path}:${line}` : path, 200)) {
  return PARTS.map(({ title, kinds }) => ({ title, lines: findings.filter(({ kind }) => kinds.includes(kind)).map((finding) => `${place(finding)} ${SAID[finding.kind](finding)}`.trim()) })).filter(({ lines }) => lines.length > 0);
}

const list = (parts) =>
  parts.map(({ title, lines }) => [`**${title}**`, "", ...lines.slice(0, AT_MOST).map((line) => `- ${line}`), ...(lines.length > AT_MOST ? [`- and ${lines.length - AT_MOST} more`] : [])].join("\n")).join("\n\n");

export const inTerminal = (findings) =>
  sections(findings)
    .map(({ title, lines }) => [title, ...lines.map((line) => `  ${line.replaceAll("`", "")}`)].join("\n"))
    .join("\n\n");

export const MARK = "<!-- protected-code -->";

const OPENING = {
  waiting: (who) => `**This needs ${who}'s review.** It changes protected code, or starts to use some. That's fine to do, it just takes one more person.`,
  approved: (who) => `**${who} approved this.** It changes protected code, or starts to use some. Another push needs another look.`,
  own: (who) => `**This is ${who}'s own pull request, so it passes.** It changes protected code, or starts to use some.`,
  mixed: (who) => `**This needs a review, and ${who} can't review their own pull request.** Someone else pushed to this branch. Whoever wrote those commits can open their own pull request with them, and then ${who} can approve it.`,
  moved: (who) => `**This is ${who}'s own pull request, and someone else changed the branch it goes into.** When ${who} picks the branch, it passes: change it to another one and back.`,
  unknown: (who) => `**This is ${who}'s own pull request, but GitHub didn't say who pushed to its branch.** Run the Protected code workflow again with this number.`,
  clear: () => "**Nothing here needs a special review now.** An earlier version did.",
};

/** The one comment on a PR. It's changed in place. */
export function commentFor({ state, findings, who, repo, sha }) {
  const place = ({ path, line }) => `[${code(line ? `${path} line ${line}` : path, 200)}](https://github.com/${repo}/blob/${sha}/${path.split("/").map(encodeURIComponent).join("/")}${line ? `#L${line}` : ""})`;
  return [
    MARK,
    OPENING[state](who),
    ...(state === "clear" ? [] : [list(sections(findings, place))]),
    `<sub>Checked at ${sha.slice(0, 7)}, by a script that only reads the code. [What's protected, and why](https://github.com/${repo}/blob/main/docs/protected-code.md)</sub>`,
  ].join("\n\n");
}

/** GitHub takes 140 characters. */
export function statusFor(state, count, who) {
  const things = `${count} ${count === 1 ? "thing" : "things"}`;
  return {
    waiting: { state: "failure", description: `Needs ${who}'s review: ${things} in the comment` },
    mixed: { state: "failure", description: `Someone else pushed to ${who}'s branch, so it needs a pull request of its own` },
    moved: { state: "failure", description: `Someone else changed the branch this goes into. ${who} has to pick it` },
    unknown: { state: "failure", description: "GitHub didn't say who pushed to this branch. Run the check again" },
    approved: { state: "success", description: `${who} approved this version` },
    own: { state: "success", description: `${who}'s own pull request: ${things} in the comment` },
    clear: { state: "success", description: "Nothing protected is changed or newly used" },
  }[state];
}
