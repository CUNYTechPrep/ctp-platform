import { describe, expect, it } from "vitest";
import { waitingOn } from "./message.mjs";
import { codeRabbitHeadline, teamPullRequests, toPullRequests } from "./pull-requests.mjs";
import { SAMPLE_PULL_REQUESTS, samplePullRequest } from "./sample.mjs";
import { TEAMS } from "./teams.mjs";

const team = (id) => TEAMS.find((entry) => entry.id === id);
const one = (extra) => toPullRequests([samplePullRequest(1, "A change", extra)])[0];
const waiting = (extra, isRecent = () => false) => waitingOn(teamPullRequests({ labels: ["module: events"] }, [{ ...one(extra), labels: ["module: events"] }], isRecent)[0]);
const review = (login, oid, state = "COMMENTED") => ({ state, author: { login }, commit: { oid } });

describe("codeRabbitHeadline", () => {
  it("reads the level and the bold line from a real comment's layout", () => {
    const body = '<!-- coderabbit-ai-generated:v1 -->\n\n**<picture><img src="https://example.com/a.svg" alt=""></picture> Major** · **Functional Correctness** · **Quick win**\n\n**Document `interviewer` as `false` only.**\n\nThis reference permits it.';
    expect(codeRabbitHeadline(body)).toEqual({ serious: true, headline: "Document interviewer as false only." });
    expect(codeRabbitHeadline(body.replace("Major", "Minor")).serious).toBe(false);
    expect(codeRabbitHeadline("Something else")).toEqual({ serious: false, headline: "" });
  });
});

describe("toPullRequests", () => {
  it("counts open comments and keeps nothing a person wrote", () => {
    const [pull] = toPullRequests(SAMPLE_PULL_REQUESTS);
    expect([pull.fromCodeRabbit, pull.serious, pull.fromPeople, pull.revised]).toEqual([2, 1, 1, true]);
    expect(pull.headlines).toEqual(["Check the role before writing attendance.", "Handle an event with no end time."]);
    for (const word of ["someone", "the-author", "one query"]) expect(JSON.stringify(pull).includes(word)).toBe(false);
  });
});

describe("teamPullRequests", () => {
  it("finds the team on the pull request, its issue, or the feature above it", () => {
    const pulls = toPullRequests(SAMPLE_PULL_REQUESTS);
    const numbers = (id) => teamPullRequests(team(id), pulls, () => false).map((pull) => pull.number);
    expect(numbers("events")).toEqual([131]);
    expect(numbers("showcase")).toEqual([132]);
    expect(numbers("admin")).toEqual([]);
  });
});

describe("waitingOn", () => {
  it("says what comes next", () => {
    expect(waiting({})).toBe("no review yet");
    expect(waiting({ isDraft: true })).toBe("draft");
    expect(waiting({ reviews: { pageInfo: { hasPreviousPage: false }, nodes: [review("coderabbitai", "new")] } })).toBe("review comments all resolved");
    expect(waiting({ reviews: { pageInfo: { hasPreviousPage: false }, nodes: [review("coderabbitai", "old")] } })).toBe("new commits since its last review");
    expect(waiting({ reviews: { pageInfo: { hasPreviousPage: false }, nodes: [review("someone", "new", "APPROVED")] }, reviewDecision: "APPROVED" })).toBe("approved");
    expect(waiting({ commits: { nodes: [{ commit: { statusCheckRollup: { state: "FAILURE" } } }] } })).toBe("no review yet, checks failing");
  });
  it("never says it's all resolved when it isn't, or when it can't tell", () => {
    const reviewed = { reviews: { pageInfo: { hasPreviousPage: false }, nodes: [review("someone", "new", "CHANGES_REQUESTED")] } };
    expect(waiting({ ...reviewed, reviewDecision: "CHANGES_REQUESTED" })).toBe("changes requested");
    expect(waiting({ ...reviewed, reviewThreads: { pageInfo: { hasNextPage: true }, nodes: [] } })).toBe("more review threads than this can count");
    expect(waiting({ reviews: { pageInfo: { hasPreviousPage: true }, nodes: [review("the-author", "new")] } })).toBe("review comments all resolved");
  });
  it("doesn't take the author's own replies for a review", () => {
    expect(waiting({ reviews: { pageInfo: { hasPreviousPage: false }, nodes: [review("the-author", "new")] } })).toBe("no review yet");
    expect(waiting({ reviews: { pageInfo: { hasPreviousPage: false }, nodes: [review("coderabbitai", "old"), review("the-author", "new")] } })).toBe("new commits since its last review");
  });
  it("counts new comments from people since the last brief", () => {
    const comment = (createdAt, type, login) => ({ createdAt, author: { __typename: type, login } });
    const comments = { pageInfo: { hasPreviousPage: false }, nodes: [comment("2027-03-08T10:00:00Z", "User", "someone"), comment("2027-03-08T10:00:00Z", "Bot", "coderabbitai"), comment("2027-03-08T10:00:00Z", "User", "the-author"), comment("2027-03-01T10:00:00Z", "User", "someone")] };
    expect(waiting({ comments }, (time) => time > "2027-03-05T14:17:00Z")).toBe("1 new comment in the conversation, no review yet");
  });
});
