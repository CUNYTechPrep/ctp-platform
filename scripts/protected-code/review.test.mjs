import { describe, expect, it } from "vitest";
import { decide } from "./review.mjs";

const [OLD, NOW] = ["a".repeat(40), "b".repeat(40)];
const [NOON, ONE, TWO] = [12, 13, 14].map((hour) => `2027-02-01T${hour}:00:00Z`);
const review = (user, state, sha = NOW, at = ONE) => ({ user, state, sha, at });
const push = (actor, after = NOW) => ({ actor, after });
const ask = (more = {}) => decide({ findings: [{ kind: "file" }], pull: { author: "maya", sha: NOW, isBranchHere: true, ...more.pull }, reviews: more.reviews ?? [], moved: more.moved ?? null, pushes: more.pushes ?? null, reviewers: more.reviewers ?? ["ryan"] });

describe("a PR with protected code", () => {
  it("is fine when there's nothing protected in it", () => expect(decide({ findings: [], pull: { author: "maya", sha: NOW }, reviews: [], moved: null, pushes: null, reviewers: ["ryan"] })).toBe("clear"));
  it("waits for a review", () => expect(ask()).toBe("waiting"));
  it("goes on once Ryan approved this version", () => expect(ask({ reviews: [review("ryan", "APPROVED")] })).toBe("approved"));
  it("waits again after another push", () => expect(ask({ reviews: [review("ryan", "APPROVED", OLD)] })).toBe("waiting"));
  it("doesn't count someone else's approval", () => expect(ask({ reviews: [review("sam", "APPROVED")] })).toBe("waiting"));
  it("keeps an approval when Ryan only comments after it", () => expect(ask({ reviews: [review("ryan", "APPROVED"), review("ryan", "COMMENTED")] })).toBe("approved"));
  it("waits again when it gets another branch to go into", () => expect(ask({ reviews: [review("ryan", "APPROVED")], moved: { actor: "maya", at: TWO } })).toBe("waiting"));
  it("waits again when that was in the same second", () => expect(ask({ reviews: [review("ryan", "APPROVED")], moved: { actor: "maya", at: ONE } })).toBe("waiting"));
  it("goes on with an approval from after that", () => expect(ask({ reviews: [review("ryan", "APPROVED")], moved: { actor: "maya", at: NOON } })).toBe("approved"));
  it.each(["CHANGES_REQUESTED", "DISMISSED"])("waits when the newest is %s", (state) => expect(ask({ reviews: [review("ryan", "APPROVED"), review("ryan", state)] })).toBe("waiting"));
});

describe("Ryan's own PR", () => {
  const own = (pushes, pull = {}) => ask({ pull: { author: "ryan", ...pull }, pushes });
  it("passes when only Ryan pushed", () => expect(own([push("ryan"), push("ryan", OLD)])).toBe("own"));
  it("doesn't pass when someone else pushed last", () => expect(own([push("maya"), push("ryan", OLD)])).toBe("mixed"));
  it("doesn't pass when Ryan pushed on top of someone else", () => expect(own([push("ryan"), push("maya", OLD)])).toBe("mixed"));
  it("doesn't pass when nobody is known to have pushed this version", () => expect(own([push("ryan", OLD)])).toBe("mixed"));
  it("doesn't pass when GitHub won't say who pushed", () => expect(own(null)).toBe("unknown"));
  it("doesn't pass from a fork, where we can't see who pushed", () => expect(own([push("ryan")], { isBranchHere: false })).toBe("waiting"));
  it("passes when Ryan changed the branch it goes into", () => expect(ask({ pull: { author: "ryan" }, pushes: [push("ryan")], moved: { actor: "ryan", at: ONE } })).toBe("own"));
  it("doesn't pass when someone else changed it", () => expect(ask({ pull: { author: "ryan" }, pushes: [push("ryan")], moved: { actor: "maya", at: ONE } })).toBe("moved"));
  it("can't be approved by Ryan", () => expect(ask({ pull: { author: "ryan" }, pushes: [push("maya")], reviews: [review("ryan", "APPROVED")] })).toBe("mixed"));
  it("can be approved by a second reviewer, once there is one", () => {
    const pushes = [push("maya")];
    const reviewers = ["ryan", "sam"];
    expect(ask({ pull: { author: "ryan" }, pushes, reviewers })).toBe("waiting");
    expect(ask({ pull: { author: "ryan" }, pushes, reviewers, reviews: [review("sam", "APPROVED")] })).toBe("approved");
  });
});
