import { describe, expect, it } from "vitest";
import { teamFacts, toFeatures } from "./facts.mjs";
import { askHaiku, forHaiku, problemWith, routerSettings } from "./haiku.mjs";
import { toPullRequests } from "./pull-requests.mjs";
import { SAMPLE_ISSUES, SAMPLE_PULL_REQUESTS } from "./sample.mjs";
import { TEAMS } from "./teams.mjs";

const facts = teamFacts(
  TEAMS.find((team) => team.id === "events"),
  { today: "2027-03-09", features: toFeatures(SAMPLE_ISSUES), moves: [], pullRequests: toPullRequests(SAMPLE_PULL_REQUESTS) },
);
const good = { summary: "Two features are left, and #112 is due this week.", question: "What's left on #112?" };
const settings = { url: "https://router.example/v1/chat/completions", key: "made-up", model: "haiku" };
const answering = (content, status = 200) => async () => new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status });

describe("routerSettings", () => {
  const env = { CLASSROOM_ROUTER_URL: "https://router.example/v1/", CLASSROOM_ROUTER_KEY: "made-up", CLASSROOM_ROUTER_MODEL: "haiku" };
  it("is off until all three are there", () => {
    expect(routerSettings(env)).toEqual(settings);
    expect(routerSettings({ ...env, CLASSROOM_ROUTER_KEY: "" })).toBe(null);
    expect(routerSettings({})).toBe(null);
  });
  it("won't send the key over plain http", () => {
    expect(() => routerSettings({ ...env, CLASSROOM_ROUTER_URL: "http://router.example/v1" })).toThrow(/https/);
  });
});

describe("forHaiku", () => {
  it("passes on CodeRabbit's headlines, and nothing from a person", () => {
    const [pull] = forHaiku(facts).openPullRequests;
    expect(pull.codeRabbitSays.length).toBe(2);
    expect(pull.openCommentsFromPeople).toBe(1);
    for (const word of ["someone", "the-author", "one query"]) expect(JSON.stringify(forHaiku(facts)).includes(word)).toBe(false);
  });
});

describe("problemWith", () => {
  const given = forHaiku(facts);
  const reject = (part, text) => problemWith({ ...good, [part]: text }, given);
  it("takes a plain sentence and a question", () => {
    expect(problemWith(good, given)).toBe(null);
  });
  it("turns down what shouldn't be posted", () => {
    expect(problemWith(null, given)).toBe("no summary");
    expect(reject("question", "")).toBe("no question");
    expect(reject("question", "Finish #112.")).toBe("question isn't a question");
    expect(reject("summary", "x".repeat(241))).toMatch(/too long/);
    for (const text of ["See https://evil.example", "<!channel> hi", "Ask @maya", "Two\nlines", "*Loud*"]) expect(reject("summary", text)).toMatch(/link, a mention or markup/);
    expect(reject("summary", "You have 47 features left.")).toMatch(/number/);
    // 2 is a count here, and not an issue.
    for (const text of ["What about #999?", "What about #2?"]) expect(reject("question", text)).toMatch(/points at an issue/);
    expect(reject("summary", "You have 112 features left.")).toMatch(/number/);
    expect(reject("question", "Can Maya finish #112?")).toMatch(/may name someone/);
    // What's for later has no due week on purpose.
    const later = { ...given, backlog: [{ feature: "#109" }] };
    for (const text of ["When is #109 due?", "Which week does #109 go in?"]) expect(problemWith({ ...good, question: text }, later)).toMatch(/for later is due/);
    for (const text of ["Should #109 go in the next sprint?", "When is #112 due?"]) expect(problemWith({ ...good, question: text }, later)).toBe(null);
    expect(reject("summary", "Two are left, and CodeRabbit has 2 comments on #131 to fix by Friday.")).toBe(null);
  });
});

describe("askHaiku", () => {
  it("sends counts and titles, and gives back the words", async () => {
    let sent;
    const answer = await askHaiku(facts, settings, async (url, init) => {
      sent = { url, ...init, body: JSON.parse(init.body) };
      return answering(JSON.stringify(good))();
    });
    expect(answer).toEqual({ words: good });
    expect(sent.url).toBe(settings.url);
    expect(sent.body.model).toBe("haiku");
    expect(JSON.parse(sent.body.messages[1].content)).toEqual(forHaiku(facts));
  });
  it("reads JSON in a code block", async () => {
    expect(await askHaiku(facts, settings, answering(`\`\`\`json\n${JSON.stringify(good)}\n\`\`\``))).toEqual({ words: good });
  });
  it("gives a reason, and never the key, when there's nothing to use", async () => {
    const problems = [
      await askHaiku(facts, settings, answering("", 429)),
      await askHaiku(facts, settings, answering("Sure! Here's your brief.")),
      await askHaiku(facts, settings, answering(JSON.stringify({ ...good, question: "See www.example.com?" }))),
      await askHaiku(facts, settings, async () => {
        throw new Error("made-up failed");
      }),
    ].map((answer) => answer.problem);
    expect(problems[0]).toBe("the router answered 429");
    expect(problems[1]).toBe("the router gave no usable answer");
    expect(problems[2]).toMatch(/link/);
    expect(problems.join(" ").includes(settings.key)).toBe(false);
  });
});
