import { describe, expect, it } from "vitest";

import { decodeFile, hideSecrets, MAX_LOG_CHARS, prepareLog } from "./ai-log";

// Put together here, so nothing that looks like a real key is in this repo.
const long = (length: number) => "a1B2c3D4".repeat(Math.ceil(length / 8)).slice(0, length);

describe("hideSecrets", () => {
  it.each([
    ["a key", `use ${"sk-"}ant-${long(40)} for it`],
    ["a GitHub token", `${"gh"}p_${long(36)}`],
    ["an AWS key", `id ${"AK"}IA${"ABCD1234".repeat(2)}`],
    ["a signed token", `${"ey"}J${long(20)}.${long(30)}.${long(20)}`],
    ["a login in an address", `postgres://ctp:${long(12)}@db.example.com/ctp`],
    ["a header", `Authorization: Bearer ${long(24)}`],
    ["a private key", `${"-----BEGIN "}RSA PRIVATE KEY-----\n${long(60)}\n${long(60)}`],
    ["an unknown long key", `the value ${long(40)} is new`],
    ["a password in a sentence", `my password is ${long(8)}!`],
    ["a setting in code", `apiKey: "${long(14)}",`],
  ])("hides %s", (_name, text) => {
    const hidden = hideSecrets(text);
    expect(hidden).toContain("[hidden]");
    expect(hidden).not.toContain("a1B2");
  });

  it("hides what an .env file holds, and keeps its names", () => {
    expect(hideSecrets("DATABASE_URL=here\nexport PORT=8787\nconst port = 8787;")).toBe("DATABASE_URL=[hidden]\nexport PORT=[hidden]\nconst port = 8787;");
  });

  it.each([
    ["a key setting in the middle of a line", `then run OPENAI_KEY=${long(9)} pnpm dev`],
    ["a password setting", `DB_PASS: ${long(8)}`],
    ["one in JSON", `{"MY_APP_KEY": "${long(9)} and more"}`],
    ["one with more after it", `use SECRET_KEY_BASE=${long(9)} here`],
    ["one from code", `process.env.STRIPE_KEY === "${long(9)}"`],
    ["a small one", `db_pass = "${long(8)}"`],
    ["one in camel case", `{ dbPass: '${long(8)}' }`],
    ["a small key", `stripe_key: ${long(16)}`],
    ["a key in camel case", `const c = { stripeKey: "${long(16)}" }`],
    ["a Neon password", `it's ${"np"}g_${long(12)} on staging`],
    ["a Neon key", `${"na"}pi_${long(40)}`],
    ["an added line", `+OPENAI=${long(9)}`],
    ["a removed line", `-  export OPENAI=${long(9)}`],
    ["a line in a quote", `> OPENAI=${long(9)}`],
    ["a line with its number", `   12→OPENAI=${long(9)}`],
    ["a Dockerfile", `ENV OPENAI=${long(9)}`],
    ["curl -u", `curl -u maya:${long(8)} https://example.com`],
    ["curl -u with quotes", `curl -s -u "maya:${long(8)} x" https://example.com`],
    ["curl with letters together", `curl -su maya:${long(8)} https://example.com`],
    ["curl -u without a space", `curl -umaya:${long(8)} https://example.com`],
    ["curl --user", `curl --user=${long(12)}: https://example.com`],
    ["curl -u with only the password in quotes", `curl -u maya:"${long(8)} x" https://example.com`],
    ["curl -u without a name", `curl -u :${long(12)} https://example.com`],
    ["curl -u on a line of its own", `curl \\\n-u maya:${long(8)} \\\n  https://example.com`],
    ["an added line with its number", `   12 + OPENAI=${long(9)}`],
    ["a small one that's compared", `if (dbPass === "${long(8)}")`],
    ["a login for a mail server", `auth: { user: "maya", pass: "${long(8)}" }`],
    ["all of a key that goes on after what we know", `webhookSecret: ${"wh"}sec_${long(20)}+xyz/${long(8)}`],
    ["all of a password that starts like a key", `password: ${"np"}g_${long(8)}!${long(4)}`],
  ])("hides %s", (_name, text) => {
    const hidden = hideSecrets(text);
    expect(hidden).toContain("[hidden]");
    expect(hidden).not.toContain("a1B2");
    expect(hidden).not.toContain("and more");
    // The browser does it and the server does it again.
    expect(hideSecrets(hidden)).toBe(hidden);
  });

  it("keeps the names, and the rest of the line", () => {
    expect(hideSecrets(`+DB_PASS=${long(8)}\ncurl -u maya:${long(8)} https://example.com/a`)).toBe("+DB_PASS=[hidden]\ncurl -u [hidden] https://example.com/a");
  });

  it("hides email addresses and the name in a home folder", () => {
    expect(hideSecrets("maya@example.com ran /Users/maya/app and /home/maya/x and C:\\Users\\maya\\x")).toBe("[email] ran /Users/me/app and /home/me/x and C:\\Users\\me\\x");
  });

  it("hides a password on the next line, and leaves who speaks next", () => {
    for (const before of ["the password is:\n", "the password is: ", "password:\n", "the token is\n"]) expect(hideSecrets(`${before}${long(8)}`)).toBe(`${before}[hidden]`);
    for (const text of ["Agent: Let me look at the token:\n\nYou: No, stop.", "You: this is the password is\n\nAgent: Thanks."]) expect(hideSecrets(text)).toBe(text);
  });

  it("hides a value on the next line, also after a line of an .env file", () => {
    for (const end of ["the token is", "the password is:", "and the api key:"]) expect(hideSecrets(`API_TOKEN=${long(9)}, ${end}\n${long(8)} works`)).toBe("API_TOKEN=[hidden]\n[hidden] works");
    expect(hideSecrets(`API_TOKEN=${long(9)}, the token is\nDB_PASS=one two`)).toBe("API_TOKEN=[hidden]\nDB_PASS=[hidden]");
    expect(hideSecrets("the token is\nOPENAI_KEY: hunter2")).not.toContain("hunter2");
  });

  it("reads a big file in one go", () => {
    const long = 200_000;
    const start = performance.now();
    for (const text of ["a".repeat(long), "a.".repeat(long / 2), "\n".repeat(long), "a-".repeat(long / 2), "A1".repeat(long / 2), "A_KEY".repeat(long / 5), "a_key".repeat(long / 5), "aPass".repeat(long / 5), "-u".repeat(long / 2), "-u ".repeat(long / 3), " +".repeat(long / 2), "A_KEY ".repeat(long / 6), "1 ".repeat(long / 2), " ".repeat(long), `1${"\t".repeat(long)}`, " -u=".repeat(long / 4), " -u:'".repeat(long / 5), "-u,".repeat(long / 3), "aKey=".repeat(long / 5), "x_pass==".repeat(long / 8)]) hideSecrets(text);
    // Going over it again from every letter would take minutes.
    expect(performance.now() - start).toBeLessThan(5_000);
  });

  it("reads a long gap or a long word once", () => {
    const gap = " ".repeat(MAX_LOG_CHARS);
    const start = performance.now();
    for (const text of [`run -u${gap}x`, `\\\n-u${gap}x`, `-u${gap}x`, `--user ${gap}x`, `-u${"\t".repeat(MAX_LOG_CHARS)}x`, `${"ey"}J-`.repeat(MAX_LOG_CHARS / 4)]) expect(hideSecrets(text)).toBe(text);
    // Each gap is read once, however long it is.
    expect(performance.now() - start).toBeLessThan(1_000);
    expect(hideSecrets(`curl -u${" ".repeat(50)}maya:${long(8)}`)).toBe(`curl -u${" ".repeat(50)}[hidden]`);
    expect(hideSecrets(`curl --user  =  maya:${long(8)}`)).toBe("curl --user  =  [hidden]");
    for (const count of [8, 1_000, 1_001, 5_000]) expect(hideSecrets(`token eyJ${"a".repeat(count)}.${long(8)}.${long(8)} here`)).toBe("token [hidden] here");
  });

  it("leaves talk about code alone", () => {
    for (const text of ["-u maya:shortpw", "Run `-u maya:shortpw` again", "(--user maya:shortpw)", "ran it:\n-u maya:shortpw", "-umaya:shortpw", "-su 'maya:shortpw'", `stripeKey: "${"a-".repeat(101)}1"`]) expect(hideSecrets(text)).toContain("[hidden]");
    expect(hideSecrets("Run `-u maya:shortpw` again")).toBe("Run `-u [hidden]` again");
    for (const text of ["The keyboard shortcut is broken.", "Add an index on user_id, then run the 12 tests.", "for (const item of items) total += item.price;", "See https://example.com/docs/a-very-long-page-name-that-goes-on-and-on", "All 12 tests pass: nice.", "bypass: true", "primary_key: id, foreign_key: user_id", "sort({ sortKey: createdAt, key: item.id })", "- The first one works.\n+ The second doesn't.", "git push -u origin main", "docker run --user node app", "- [ ] MAX is 5", "-status: open\n+status: closed", "-button:hover {", "-ul:hover {", "--user-select: none;"]) expect(hideSecrets(text)).toBe(text);
  });
});

describe("prepareLog", () => {
  const line = (value: object) => JSON.stringify(value);

  it("takes only what was said from a session file", () => {
    const log = [
      line({ type: "summary", summary: "Search" }),
      line({ type: "user", message: { role: "user", content: "Add search.<system-reminder>be nice</system-reminder>" } }),
      line({ type: "assistant", message: { role: "assistant", content: [{ type: "thinking", thinking: "hm" }, { type: "text", text: "Done." }, { type: "tool_use", name: "Read", input: { file: ".env" } }] } }),
      line({ type: "user", message: { role: "user", content: [{ type: "tool_result", content: "SECRET FILE" }] } }),
      line({ type: "user", isMeta: true, message: { role: "user", content: "Caveat" } }),
      line({ type: "response_item", payload: { type: "message", role: "user", content: [{ type: "input_text", text: "No, only the title." }] } }),
      "{ broken",
    ].join("\n");
    expect(prepareLog(log)).toEqual({ text: "You: Add search.\n\nAgent: Done.\n\nYou: No, only the title.", shortened: false });
  });

  it("leaves out the agent's own summary of a long session", () => {
    const log = [line({ isCompactSummary: true, message: { role: "user", content: "I rewrote the test." } }), line({ message: { role: "user", content: "Go on." } })].join("\n");
    expect(prepareLog(log).text).toBe("You: Go on.");
  });

  it("leaves out what the tool sent in their name", () => {
    const user = (content: unknown, more = {}) => line({ type: "user", message: { role: "user", content }, ...more });
    const log = [
      user("Add search.", { origin: { kind: "human" } }),
      user("<task-notification>\n<status>done</status>\n</task-notification>", { origin: { kind: "task-notification" } }),
      // The same without saying where it's from, and with an id in the tag.
      user("<task-notification>\n<status>done</status>\n</task-notification>"),
      user('<system-reminder id="a1">\nbe nice\n</system-reminder id="a1">'),
      user("[Request interrupted by user for tool use]"),
      user("[Image: original 390x844, displayed at 353x764.]\nThe button is cut off."),
      // A copy of what went to the model.
      line({ type: "api-request-blob", hash: "a1", message: { role: "user", content: "Add search." } }),
      line({ type: "attachment", attachment: { type: "queued_command", commandMode: "task-notification", prompt: "A command finished.", origin: { kind: "task-notification" } } }),
      line({ type: "attachment", attachment: { type: "queued_command", commandMode: "prompt", prompt: "I'm another agent.", origin: { kind: "peer" } } }),
      line({ type: "attachment", attachment: { type: "todo_reminder", content: "Two left." } }),
    ].join("\n");
    expect(prepareLog(log).text).toBe("You: Add search.\n\nYou: The button is cut off.");
  });

  it("keeps what they typed while the agent was working", () => {
    const typed = (prompt: unknown) => line({ type: "attachment", attachment: { type: "queued_command", commandMode: "prompt", prompt, origin: { kind: "human" } } });
    expect(prepareLog([typed("Only the title."), typed([{ type: "text", text: "And make it bold." }])].join("\n")).text).toBe("You: Only the title.\n\nYou: And make it bold.");
  });

  it("leaves a tag the agent wrote about alone", () => {
    const content = "Wrap it in <system-reminder>like this</system-reminder>.";
    expect(prepareLog(line({ type: "assistant", message: { role: "assistant", content } })).text).toBe(`Agent: ${content}`);
  });

  it("keeps a sample chat inside the turn it's in", () => {
    expect(prepareLog(line({ message: { role: "assistant", content: "Like this:\nYou: Hi\nAgent: Hello" } })).text).toBe("Agent: Like this:\n You: Hi\n Agent: Hello");
  });

  it("gives the same when it reads what it made once more, also with JSON in it", () => {
    const { text } = prepareLog([line({ message: { role: "user", content: `Send this:\n${line({ role: "user", content: "hi" })}` } }), line({ message: { role: "assistant", content: "Done." } })].join("\n"));
    expect(text).toContain("Agent: Done.");
    expect(prepareLog(text).text).toBe(text);
  });

  it("starts a long session at a whole turn", () => {
    const { text } = prepareLog(Array.from({ length: 60 }, (_, at) => line({ message: { role: "user", content: `turn ${at}\n${"word ".repeat(300)}` } })).join("\n"));
    expect(text).toMatch(/^You: turn \d/);
  });

  it("gives nothing for a file it can't read, since that could be all tool output", () => {
    const tool = { type: "tool", output: "SECRET FILE" };
    for (const file of [line(tool), JSON.stringify(tool, null, 2), JSON.stringify([tool]), JSON.stringify([tool], null, 2), `{ "type": "tool", "output": "SECRET`]) expect(prepareLog(file).text).toBe("");
  });

  it("reads a file with everything in one list", () => {
    const said = [{ role: "user", content: "Add search." }, { type: "tool", output: "SECRET FILE" }, { role: "assistant", content: "Done." }];
    for (const file of [said, { messages: said }]) expect(prepareLog(JSON.stringify(file, null, 2)).text).toBe("You: Add search.\n\nAgent: Done.");
  });

  it("keeps plain text that starts with a bracket", () => {
    expect(prepareLog("[12:01] me: only the title").text).toBe("[12:01] me: only the title");
  });

  it("keeps plain text the way it is, without secrets", () => {
    expect(prepareLog(`  > fix it\nTOKEN=${long(9)}\n`)).toEqual({ text: "> fix it\nTOKEN=[hidden]", shortened: false });
  });

  it("keeps the end of a long one, from the start of a line, and cuts long turns", () => {
    const { text, shortened } = prepareLog(`${"an early line\n".repeat(5_000)}the last line`);
    expect(shortened).toBe(true);
    expect(text.length).toBeLessThanOrEqual(MAX_LOG_CHARS);
    expect(text).toMatch(/^an early line\n[\s\S]*the last line$/);
    expect(prepareLog(line({ message: { role: "assistant", content: "word ".repeat(1_000) } })).text.length).toBeLessThan(700);
  });

  it("hides a key before it cuts the turn it's in", () => {
    const key = `${"sk-"}ant-${long(40)}`;
    const { text } = prepareLog(line({ message: { role: "assistant", content: `${"x ".repeat(295)}${key} ${"y ".repeat(200)}` } }));
    expect(text).not.toContain("sk-");
  });
});

// In the form that the tools really write: Claude Code 2.1.358 and OpenCode 1.19.6.
describe("a session's exported file", () => {
  const pad = (line: string) => line.padEnd(80);

  it("reads what /export in Claude Code writes, without what tools did", () => {
    const file = [
      " ▐▛███▛█   Claude Code v2.1.358", "▝▜██████▀  Opus 5.6 · API Usage Billing", " ▝▝   ▝▝   /home/someone/app", "", "",
      pad("❯ Add a waiting list to the event page."), pad("  Keep it small."), "",
      "● I'll look at the page first.", "", "  Listed 1 directory (ctrl+o to expand)", "",
      "● Bash(cat notes.txt)", "  ⎿  private notes", "     and more of them", "",
      "● Done. Here's what changed:", "", "  - a list", "  - a button", "",
      "✻ Worked for 12s", "",
      pad("❯ That breaks."), pad(""), pad("  ❯ not a turn"), pad("  ● nor this"), "",
      "● You're right.",
    ].join("\n");
    expect(prepareLog(file).text).toBe("You: Add a waiting list to the event page.\nKeep it small.\n\nAgent: I'll look at the page first.\n\nAgent: Done. Here's what changed:\n\n- a list\n- a button\n\nYou: That breaks.\n\n❯ not a turn\n● nor this\n\nAgent: You're right.");
    // On a Mac the agent's mark is another one, and Windows ends lines its own way.
    expect(prepareLog(file.replaceAll("●", "⏺").replaceAll("\n", "\r\n")).text).toContain("Agent: You're right.");
  });

  it("hides all of a key that was broken over two lines", () => {
    const key = `${"sk-"}ant-${long(104)}`;
    const file = [pad(`❯ ${"key is "}${key.slice(0, 70)}`), pad(`  ${key.slice(70)} and more`), "", `● You used ${key.slice(0, 69)}`, `  ${key.slice(69)} there.`].join("\n");
    expect(prepareLog(file).text).toBe("You: key is [hidden]\n[hidden] and more\n\nAgent: You used [hidden]\n[hidden] there.");
  });

  it("still hides a secret in the line after a long one", () => {
    const after = (next: string, ...more: string[]) => prepareLog(["❯ Go on.", "", `● ${"word ".repeat(10)}lib/homework/some-long-name.ts`, ...[next, ...more].map((one) => `  ${one}`)].join("\n")).text.split("\n").slice(3).join("\n");
    expect(after("TOKEN=abc")).toBe("TOKEN=[hidden]");
    expect(after(`${"sk-"}ant-${long(40)} is it`)).toBe("[hidden] is it");
    expect(after("The password is hunter2")).toBe("[hidden] password is [hidden]");
    expect(after("password is hunter2")).toBe("[hidden] is [hidden]");
    expect(after("-----BEGIN PRIVATE KEY-----", long(64), "c2hvcnQ=", "-----END PRIVATE KEY-----", "Done.")).toBe("[hidden]\nDone.");
  });

  it("hides both parts of a broken key when the second line has a secret too", () => {
    const key = `${"sk-"}ant-${long(60)}`;
    const said = (rest: string) => prepareLog(["❯ Go on.", "", `● ${"x".repeat(78 - 60)} ${key.slice(0, 59)}`, `  ${key.slice(59)} ${rest}`].join("\n")).text;
    for (const rest of ["and password=hunter2", "", `and ${"ghp_"}${long(36)}`]) {
      const text = said(rest);
      for (const part of [key.slice(0, 20), key.slice(59), "hunter2", "ghp_"]) expect(text).not.toContain(part);
    }
  });

  it("leaves out what a tool printed, however long the line before it is", () => {
    for (const length of [50, 57, 58, 90]) {
      const action = `● Read(/workspace/${"a".repeat(length)}.txt)`;
      const lines = action.length > 80 ? [action.slice(0, 80), `  ${action.slice(80)}`] : [action];
      expect(prepareLog(["❯ Update the page.", "", ...lines, "  ⎿  private notes", "", "● Done."].join("\n")).text).toBe("You: Update the page.\n\nAgent: Done.");
    }
  });

  it("keeps what they typed about a tool, and not what's under it", () => {
    const after = ["", "● It expands the output."];
    expect(prepareLog(["❯ Explain (ctrl+o to expand)", ...after].join("\n")).text).toBe("You: Explain (ctrl+o to expand)\n\nAgent: It expands the output.");
    expect(prepareLog(["❯ Look at @notes.txt", "  ⎿  private notes", ...after].join("\n")).text).toBe("You: Look at @notes.txt\n\nAgent: It expands the output.");
  });

  it("isn't mixed up by JSON that someone wrote or a tool printed", () => {
    const json = JSON.stringify({ role: "user", content: "EXAMPLE" });
    expect(prepareLog(["❯ What does a message look like?", "", "● Like this:", "", `  ${json}`].join("\n")).text).toBe(`You: What does a message look like?\n\nAgent: Like this:\n\n${json}`);
    expect(prepareLog(["❯ Go on.", "", "● Bash(cat log)", "  ⎿  one", `     ${json}`, "", "● Done."].join("\n")).text).toBe("You: Go on.\n\nAgent: Done.");
  });

  it("reads what opencode export writes, without what it added itself", () => {
    const say = (role: string, ...parts: object[]) => ({ info: { id: "msg_1", role }, parts });
    const file = JSON.stringify({ info: { id: "ses_1", title: "Waiting list" }, messages: [
      say("user", { type: "text", text: "Add a waiting list." }, { type: "text", text: "Called the Read tool", synthetic: true }),
      say("assistant", { type: "reasoning", text: "Hmm" }, { type: "text", text: "I'll look first." }, { type: "tool", tool: "bash", state: { output: "private notes" } }),
      say("user", { type: "text", text: "Test it first." }),
    ] }, null, 2);
    expect(prepareLog(file).text).toBe("You: Add a waiting list.\n\nAgent: I'll look first.\n\nYou: Test it first.");
  });

  it("reads a file that PowerShell saved", () => {
    const text = "You: hi ❯";
    expect(decodeFile(new Uint8Array([0xff, 0xfe, ...Buffer.from(text, "utf16le")]))).toBe(text);
    expect(decodeFile(new TextEncoder().encode(text))).toBe(text);
  });
});
