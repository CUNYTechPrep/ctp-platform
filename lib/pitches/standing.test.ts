import { describe, expect, it } from "vitest";

import { standing, withdrawn } from "./standing";

const both = { pitches: { until: "2027-02-01T22:00:00Z", open: true }, votes: { until: "2027-02-03T22:00:00Z", open: true } };
const onlyVotes = { ...both, pitches: { ...both.pitches, open: false } };
const closed = { ...onlyVotes, votes: { ...both.votes, open: false } };
const fine = { gone: false, excused: false };

describe("the line at the top", () => {
  it("says what's turned in and until when it can change", () => {
    expect(standing(both, { pitch: false, vote: true }, fine)).toBe("Your vote is turned in. You can change it until Wednesday, February 3 at 5:00 PM.");
    expect(standing(both, { pitch: true, vote: false }, fine)).toBe("Your pitch is turned in. You can change it until Monday, February 1 at 5:00 PM, and vote for a backup until Wednesday, February 3 at 5:00 PM.");
    expect(standing(onlyVotes, { pitch: true, vote: true }, fine)).toBe("Your pitch and your vote are turned in. Pitches are closed, and you can change your vote until Wednesday, February 3 at 5:00 PM.");
    expect(standing(closed, { pitch: true, vote: true }, fine)).toBe("Your pitch and your vote are turned in. Votes are closed, so nothing can change anymore.");
  });

  it("asks for another pick, only while votes are open", () => {
    expect(standing(both, { pitch: false, vote: true }, { ...fine, gone: true })).toBe("Your vote is turned in, but something you picked isn't on the list anymore. You can pick again until Wednesday, February 3 at 5:00 PM.");
    expect(standing(closed, { pitch: false, vote: true }, { ...fine, gone: true })).not.toMatch(/pick again/);
  });

  it("says that nothing is in yet, or that it's too late", () => {
    const noDate = { pitches: { until: null, open: true }, votes: { until: null, open: true } };
    expect(standing(noDate, { pitch: false, vote: false }, fine)).toBe("Nothing is turned in yet. You can pitch until your next class starts, which has no date yet, and vote until your next class starts, which has no date yet.");
    expect(standing(onlyVotes, { pitch: false, vote: false }, fine)).toMatch(/^Nothing is turned in yet\. Pitches are closed, and you can vote until/);
    expect(standing(closed, { pitch: false, vote: false }, fine)).toMatch(/Talk to your TA or instructor\.$/);
    expect(standing(closed, { pitch: false, vote: false }, { ...fine, excused: true })).toBe("Pitches and votes are closed, and you have neither.");
  });
});

describe("what it says after a pitch is withdrawn", () => {
  const vote = { first: "pitch:a", second: null, reason: "", teammates: "", work: [], credit: "NO", updatedAt: "2027-01-30T12:00:00Z" } as const;
  const list = ["pitch:a", "choice:b", "prep"] as const;
  const words = (more: object | null, from: readonly (typeof list)[number][] = list) => withdrawn(more && { ...vote, work: [], ...more }, from);

  it("asks for a second choice only when there isn't one", () => {
    expect(words({})).toMatch(/Your backup is your first choice now\. Pick a second one, say why, and save\.$/);
    expect(words({ reason: "It's close to home." })).toMatch(/Pick a second one and save\.$/);
    expect(words({ second: "choice:b", reason: "It's close to home." })).toBe("Your pitch is withdrawn. Your vote still counts, so you don't have to pick again.");
    expect(words({}, ["pitch:a"])).toMatch(/still counts/);
  });

  it("asks for another pick when one is gone, and says when nothing is left", () => {
    for (const gone of [{ first: "pitch:gone", second: "choice:b" }, { second: "pitch:gone" }]) expect(words(gone)).toBe("Your pitch is withdrawn. Pick again under Your vote.");
    expect(words(null)).toBe("Your pitch is withdrawn. This homework isn't turned in anymore.");
  });
});
