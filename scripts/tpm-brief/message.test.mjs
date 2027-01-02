import { describe, expect, it } from "vitest";
import { teamFacts, toFeatures, toMoves } from "./facts.mjs";
import { plainWords, slackMessage } from "./message.mjs";
import { planAddress } from "./plan-address.mjs";
import { SAMPLE_EVENTS, SAMPLE_ISSUES } from "./sample.mjs";
import { TEAMS } from "./teams.mjs";

const factsFor = (id, issues = SAMPLE_ISSUES, today = "2027-03-09") =>
  teamFacts(
    TEAMS.find((team) => team.id === id),
    { today, features: toFeatures(issues), moves: toMoves(SAMPLE_EVENTS) },
  );
const events = (count, extra) =>
  Array.from({ length: count }, (_, index) => ({ number: index + 1, title: `Feature ${index + 1}`, html_url: `https://example.com/${index + 1}`, state: "open", labels: ["type: feature", "module: events"], milestone: { title: "Week 4" }, ...extra }));

describe("slackMessage", () => {
  it("lays out a whole brief", () => {
    expect(slackMessage(factsFor("events"))).toBe(
      [
        "*Events and Notifications: brief for Tuesday, March 9*",
        "Next class is Week 6, Friday, March 12. Nothing is late, and 1 feature is due this week.",
        "• *Done:* 1 of 3. New: <https://github.com/CUNYTechPrep/ctp-platform/issues/110|#110 Events table with attendance on the profile>",
        "• *Late:* nothing",
        "• *Next:* <https://github.com/CUNYTechPrep/ctp-platform/issues/112|#112 Notification settings page> (Week 6)",
        "• *Moved:* <https://github.com/CUNYTechPrep/ctp-platform/issues/111|#111 Event list and check-in page> (Week 6 to Week 8)",
        "• *Burndown:* 2 features left, 8 classes left",
        "*Ask at standup:* Can you show #112 working in the app on Friday?",
      ].join("\n"),
    );
  });

  it("links to the plan only when it knows the platform's address", () => {
    const facts = factsFor("events");
    expect(slackMessage(facts, undefined, planAddress("https://platform.example.com")).split("\n").at(-1)).toBe("<https://platform.example.com/me/sprint|Open your team's plan>");
    expect(planAddress("")).toBeNull();
    for (const wrong of ["platform.example.com", "http://platform.example.com", "https://platform.example.com/x|y"]) expect(() => planAddress(wrong), wrong).toThrow("PLATFORM_URL");
  });

  it("asks an empty board for its list, with no counts", () => {
    const message = slackMessage(factsFor("events", []));
    expect(message).toContain("There are no planned features on the board yet.");
    expect(message.includes("Burndown")).toBe(false);
  });

  it("keeps a title from pinging the channel or breaking its link", () => {
    const message = slackMessage(factsFor("events", events(1, { title: "<!channel> a|b *c* & `d`\nnew line" })));
    expect(message).toContain("|#1 &lt;!channel&gt; a b  c  &amp;  d  new line> (Week 4)");
    expect(message.includes("<!channel>")).toBe(false);
  });

  it("counts what's in the Backlog, and never asks when that's due", () => {
    const message = slackMessage(factsFor("admin"));
    expect(message).toContain("• *In the Backlog:* 1 feature");
    expect(message).not.toContain("#109");
  });

  it("shortens long lists and long titles", () => {
    const message = slackMessage(factsFor("events", events(8, { title: "x".repeat(200) })));
    expect(message).toContain("(Week 4), and 3 more");
    expect(message).toContain(`${"x".repeat(79)}…>`);
  });

  it("says so when it can't tell what moved", () => {
    const facts = teamFacts(TEAMS.find((team) => team.id === "events"), { today: "2027-03-09", features: toFeatures(SAMPLE_ISSUES), moves: null });
    expect(slackMessage(facts)).toContain("• *Moved:* too many changes on GitHub to tell");
  });

  it("uses Haiku's words when there are some, and keeps its own counts", () => {
    const message = slackMessage(factsFor("events"), { summary: "You're on pace.", question: "Is #112 close?" });
    expect(message).toContain("March 12. You're on pace.");
    expect(message).toContain("*Ask at standup:* Is #112 close?");
    expect(message).toContain("2 features left, 8 classes left");
  });
});

describe("plainWords", () => {
  it("picks the thing that matters most", () => {
    expect(plainWords(factsFor("showcase")).question).toBe("What does #104 need to work by today's class, and should something else move to make room?");
    expect(plainWords(factsFor("matching")).summary).toBe("Every planned feature is closed.");
    expect(plainWords(factsFor("admin")).summary).toBe("Nothing is late, and nothing is due this week.");
    expect(plainWords(factsFor("events", events(2))).summary).toBe("2 planned features are late.");
  });
});
