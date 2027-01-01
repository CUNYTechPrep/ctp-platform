import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";

import { readEvent, weekOf } from "./events";
import { PLATFORM } from "./platform";
import { isFromGitHub } from "./signature";

const bytes = (text: string) => new TextEncoder().encode(text);

describe("isFromGitHub", () => {
  it("knows GitHub's own example", () => {
    // From "Validating webhook deliveries" in GitHub's docs.
    const [secret, header] = ["It's a Secret to Everybody", "sha256=757107ea0eb2509fc211221cce984b8a37570b6d7586c22c46f4379c8b043e17"];
    expect(isFromGitHub(secret, bytes("Hello, World!"), header)).toBe(true);
    expect(isFromGitHub(secret, bytes("Hello, World?"), header)).toBe(false);
    expect(isFromGitHub("another", bytes("Hello, World!"), header)).toBe(false);
  });
  it("refuses a header that's missing or in another form, and an empty secret", () => {
    const hex = createHmac("sha256", "s").update("x").digest("hex");
    for (const header of [null, "", hex, `sha1=${hex}`, `sha256=${hex}0`, `sha256=${hex.slice(2)}`, "sha256="]) expect(isFromGitHub("s", bytes("x"), header), String(header)).toBe(false);
    expect(isFromGitHub("", bytes("x"), `sha256=${createHmac("sha256", "").update("x").digest("hex")}`)).toBe(false);
  });
});

const about = { installation: { id: 7 }, repository: { id: 1, full_name: "Night-Owls/Study-Map", private: true } };
const milestone = { number: 3, title: "Week 5: sign in", open_issues: 2, closed_issues: 1, updated_at: "2027-03-01T12:00:00Z", description: "secret plans" };
const issue = { number: 12, title: "Sign in", body: "a private note", user: { id: 5, login: "ana" }, labels: [{ name: "Type: Feature" }], milestone, assignees: [{ id: 5, login: "ana" }], closed_at: null, state_reason: null, updated_at: "2027-03-02T12:00:00Z" };

describe("readEvent", () => {
  it("knows from either side that an issue waits for another, and takes only the numbers", () => {
    const sides = { blocked_issue: { number: 3, title: "a private title" }, blocking_issue: { number: 9, title: "a private title" } };
    const change = (payload: object) => { const event = readEvent("issue_dependencies", { ...sides, ...about, ...payload }, null); return event && typeof event === "object" && "change" in event ? event.change : event; };
    const waits = { is: "block", on: true, blocked: { repoId: "1", number: 3 }, by: { repoId: "2", number: 9 } };
    expect(change({ action: "blocked_by_added", blocking_issue_repo: { id: 2, full_name: "a/b" } })).toEqual(waits);
    expect(change({ action: "blocking_added", repository: { ...about.repository, id: 2 }, blocked_issue_repo: { id: 1 } })).toEqual(waits);
    expect(change({ action: "blocked_by_removed", blocking_issue_repo: { id: 2 } })).toEqual({ ...waits, on: false });
    expect(change({ action: "blocked_by_added" })).toEqual({ ...waits, by: { repoId: "1", number: 9 } });
    expect(change({ action: "something_new" })).toBeNull();
    expect(change({ action: "blocked_by_added", blocking_issue: {} })).toBe("unreadable");
  });
  it("takes only what's needed from an issue", () => {
    const event = readEvent("issues", { action: "opened", issue, ...about, sender: { login: "ana" } }, null);
    expect(event).toEqual({
      of: "repo", installationId: "7", repo: { id: "1", full_name: "night-owls/study-map", private: true },
      change: {
        is: "issue", leaves: null, milestone: { number: 3, week: 5, issues: 3, changedAt: new Date("2027-03-01T12:00:00Z") },
        issue: { number: 12, pull: false, title: "Sign in", labels: ["type: feature"], milestone: 3, assigneeIds: ["5"], closedAt: null, notPlanned: false, authorId: "5", changedAt: new Date("2027-03-02T12:00:00Z") },
      },
    });
    expect(JSON.stringify(event)).not.toMatch(/ana|private note|secret/);
  });
  it("knows an issue that our own app opened by GitHub's word for both, a bot and that app", () => {
    const OURS = "4242";
    const by = (more: object, app: string | null = OURS, name = "issues") => {
      const event = readEvent(name, { ...about, action: "opened", [name === "issues" ? "issue" : "pull_request"]: { ...issue, ...more } }, app);
      return event && event !== "unreadable" && event.of === "repo" && event.change.is === "issue" ? event.change.issue.authorId : event;
    };
    const [bot, ours, another] = [{ id: 9, login: "ctp-platform[bot]", type: "Bot" }, { performed_via_github_app: { id: 4242, slug: "ctp-platform" } }, { performed_via_github_app: { id: 4343, slug: "ctp-platform" } }];
    expect(by({ user: bot, ...ours })).toBe(PLATFORM);
    // Another app, whatever it's called, and a bot without a word about its app.
    for (const more of [another, {}, { performed_via_github_app: null }, { performed_via_github_app: {} }]) expect(by({ user: bot, ...more })).toBe("9");
    // A person who used our app, and one that nobody says the kind of.
    for (const type of ["User", undefined, 1]) expect(by({ user: { id: 5, login: "ana", type }, ...ours })).toBe("5");
    // Nobody set which app is ours, or it's a pull request.
    expect([by({ user: bot, ...ours }, null), by({ user: bot, ...ours }, OURS, "pull_request")]).toEqual(["9", "9"]);
  });
  it("knows a pull request, one that isn't planned, one that's gone, and a milestone that was taken off", () => {
    const change = (name: string, payload: object) => {
      const event = readEvent(name, { ...about, ...payload }, null);
      return event && event !== "unreadable" && event.of === "repo" ? event.change : event;
    };
    expect(change("pull_request", { action: "opened", pull_request: issue })).toMatchObject({ issue: { pull: true } });
    expect(change("issues", { action: "labeled", issue: { ...issue, pull_request: {} } })).toMatchObject({ issue: { pull: true } });
    for (const state_reason of ["not_planned", "duplicate"]) expect(change("issues", { action: "closed", issue: { ...issue, state_reason, closed_at: "2027-03-02T12:00:00Z" } })).toMatchObject({ issue: { notPlanned: true } });
    expect(change("issues", { action: "closed", issue: { ...issue, state_reason: "completed", closed_at: "2027-03-02T12:00:00Z" } })).toMatchObject({ issue: { notPlanned: false } });
    for (const action of ["deleted", "transferred"]) expect(change("issues", { action, issue })).toMatchObject({ is: "issue gone", number: 12, leaves: { number: 3 } });
    expect(change("issues", { action: "demilestoned", issue: { ...issue, milestone: null }, milestone })).toMatchObject({ issue: { milestone: null }, leaves: { number: 3, issues: 3 } });
    expect(change("milestone", { action: "edited", milestone })).toMatchObject({ is: "milestone", milestone: { week: 5 } });
    expect(change("milestone", { action: "deleted", milestone })).toEqual({ is: "milestone gone", number: 3 });
  });
  it("takes that a review happened, and leaves out the words and an answer on their own", () => {
    const review = (action: string, by: number | null, submitted_at: string | null = "2027-03-02T12:00:00Z") => readEvent("pull_request_review", { ...about, action, review: { id: 9, user: by === null ? null : { id: by }, submitted_at, state: "approved", body: "a harsh word" }, pull_request: { number: 20, user: { id: 5 } } }, null);
    expect(review("submitted", 6)).toMatchObject({ change: { is: "review", id: "9", pull: 20, reviewerId: "6", approved: true } });
    expect(JSON.stringify(review("submitted", 6))).not.toContain("harsh");
    for (const event of [review("submitted", 5), review("submitted", null), review("submitted", 6, null), review("edited", 6)]) expect(event).toBeNull();
    expect(review("dismissed", 6)).toMatchObject({ change: { is: "review gone", id: "9" } });
  });
  it("reads which issues of its own repo a pull request closes", () => {
    const pull = (body: string | null) => readEvent("pull_request", { ...about, action: "opened", pull_request: { ...issue, user: { id: 5, login: "ana" }, body } }, null);
    const closes = (body: string | null) => (pull(body) as { change: { issue: { closes?: boolean } } }).change.issue.closes;
    for (const body of ["Closes #12", "<!-- a template --> Closes #12 <!-- b -->", "<!-- not ended, Closes #12", "This fixes: night-owls/study-map#3 for good", "Resolved https://github.com/night-owls/study-map/issues/4"]) expect(closes(body), body).toBe(true);
    const closing = (body: string) => (pull(body) as { change: { issue: { closing?: number[] } } }).change.issue.closing;
    expect(["Closes #12, and fixes night-owls/study-map#3. Closes #12", "Resolved https://github.com/night-owls/study-map/issues/4", "Closes someone/else#5", "See #12"].map(closing)).toEqual([[12, 3], [4], [], []]);
    // The template's comment isn't what they wrote.
    for (const body of ["See #12", "It discloses #12", "<!-- Closes #12 -->", "<!-- a --> See <!-- Closes #12 --> it", "Closes the door", null]) expect(closes(body), String(body)).toBe(false);
  });

  it("takes who opened a pull request, which one it reverts, and nothing else of its text", () => {
    const pull = (body: string | null) => readEvent("pull_request", { ...about, action: "opened", pull_request: { ...issue, user: { id: 5, login: "ana" }, body } }, null);
    const reverts = (body: string | null) => (pull(body) as { change: { issue: { reverts?: number | null } } }).change.issue.reverts;
    expect(pull("Reverts Night-Owls/study-map#7\n\nA private reason")).toMatchObject({ change: { issue: { authorId: "5", reverts: 7 } } });
    expect(JSON.stringify(pull("Reverts #7\n\nA secret reason"))).not.toMatch(/secret|ana/);
    expect([reverts("Reverts #7"), reverts("Reverts other/repo#7"), reverts("It reverts #7"), reverts(null)]).toEqual([7, null, null, null]);
  });
  it("takes that someone commented on another person's pull request, and never what they said", () => {
    const comment = (action: string, by: number | null, { type = "User", pull = true } = {}) => readEvent("issue_comment", { ...about, action, issue: { ...issue, number: 20, title: "a title", user: { id: 5 }, ...(pull && { pull_request: {} }) }, comment: { id: 9, user: by === null ? null : { id: by, login: "bo", type }, created_at: "2027-03-02T12:00:00Z", body: "a harsh word" } }, null);
    expect(comment("created", 6)).toMatchObject({ change: { is: "comment", id: "9", pull: 20, authorId: "6", at: new Date("2027-03-02T12:00:00Z") } });
    expect(JSON.stringify(comment("created", 6))).not.toMatch(/harsh|title|bo"/);
    // On an issue, from a bot, on their own, without an account, and a change of its words.
    for (const event of [comment("created", 6, { pull: false }), comment("created", 6, { type: "Bot" }), comment("created", 5), comment("created", null), comment("edited", 6)]) expect(event).toBeNull();
    expect(comment("deleted", 6)).toMatchObject({ change: { is: "comment gone", id: "9" } });
  });
  it("knows a draft, when a pull request was opened, and whether its repo is private", () => {
    const pull = (more: object) => readEvent("pull_request", { ...about, repository: { ...about.repository, private: true }, action: "opened", pull_request: { ...issue, ...more } }, null);
    expect(pull({ draft: true, created_at: "2027-03-01T12:00:00Z" })).toMatchObject({ repo: { private: true }, change: { issue: { draft: true, openedAt: new Date("2027-03-01T12:00:00Z") } } });
    expect(pull({ draft: false })).toMatchObject({ change: { issue: { draft: false } } });
  });
  it("follows where the app is", () => {
    const repositories = [{ id: 1, full_name: "A/B" }];
    const app = (action: string) => readEvent("installation", { action, installation: { id: 7 }, repositories }, null);
    for (const action of ["created", "unsuspend"]) expect(app(action)).toMatchObject({ added: [{ id: "1", full_name: "a/b" }], removed: [] });
    for (const action of ["deleted", "suspend"]) expect(app(action)).toMatchObject({ added: [], removed: "all" });
    expect(app("new_permissions_accepted")).toBeNull();
    expect(readEvent("installation_repositories", { action: "removed", installation: { id: 7 }, repositories_removed: repositories }, null)).toMatchObject({ added: [], removed: [{ id: "1" }] });
  });
  it("leaves out other events, and says when the format is another one", () => {
    for (const name of ["ping", "push", "", "constructor"]) expect(readEvent(name, {}, null)).toBeNull();
    for (const name of ["issues", "pull_request", "milestone", "pull_request_review", "issue_comment", "installation", "installation_repositories"]) for (const payload of [null, {}, []]) expect(readEvent(name, payload, null), name).toBe("unreadable");
  });
});

it("reads the week from the title of a milestone, like the TPM brief", async () => {
  // @ts-ignore: a plain script without types
  const brief = (await import("../../scripts/tpm-brief/facts.mjs")) as { weekOf: (title: string) => number | null };
  for (const title of ["Week 5", " week 05: sign in", "Week 13", "Week 14", "Week 0", "Week 123", "Weekend", "v1"]) expect(weekOf(title), title).toBe(brief.weekOf(title));
});
