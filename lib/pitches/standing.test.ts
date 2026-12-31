import { describe, expect, it } from "vitest";

import { pitchSaved, standing, withdrawn } from "./standing";

const both = { pitches: { until: "2027-02-01T22:00:00Z", open: true }, votes: { until: "2027-02-03T22:00:00Z", open: true } };
const onlyVotes = { ...both, pitches: { ...both.pitches, open: false } };
const closed = { ...onlyVotes, votes: { ...both.votes, open: false } };
const fine = { gone: false, excused: false };
const nothing = { pitch: false, off: false, theirs: false, vote: false };
const [pitched, voted, theirs] = [{ ...nothing, pitch: true }, { ...nothing, vote: true }, { ...nothing, pitch: true, theirs: true }];

describe("the line at the top", () => {
  it("says what's turned in and until when it can change", () => {
    expect(standing(both, voted, fine)).toBe("Your ranking is turned in. You can change it until Wednesday, February 3 at 5:00 PM.");
    expect(standing(both, { ...voted, pitch: true }, fine)).toBe("Your ranking is turned in. You can change it until Wednesday, February 3 at 5:00 PM. You can change your pitch until Monday, February 1 at 5:00 PM.");
    expect(standing(closed, { ...voted, pitch: true }, fine)).toBe("Your ranking is turned in. Rankings are closed, so nothing can change anymore.");
  });

  it("asks whoever pitched to rank too, unless it's for class credit", () => {
    expect(standing(both, pitched, fine)).toMatch(/^Your pitch is on the list\. Now rank your choices, .* You can do that until Wednesday, February 3 at 5:00 PM\.$/);
    expect(standing(both, theirs, fine)).toMatch(/^Your pitch is turned in\. .* it's your project, alone or with a team, .* You can change your pitch until Monday/);
    expect(standing(closed, theirs, fine)).toMatch(/you don't rank anything\.$/);
  });

  it("says that an instructor took their pitch off the list, while they can still rank", () => {
    expect(standing(both, { ...nothing, off: true }, fine)).toBe("An instructor took your pitch off the list, so now rank your choices. You can do that until Wednesday, February 3 at 5:00 PM.");
    expect(standing(both, { ...voted, off: true }, fine)).toMatch(/^Your ranking is turned in\. You can change it until Wednesday/);
    expect(standing(closed, { ...nothing, off: true }, fine)).toMatch(/^Rankings are closed/);
    // Someone on a team has nothing to rank, before and after rankings close.
    for (const dates of [both, closed]) expect(standing(dates, { ...nothing, off: true }, { ...fine, onTeam: true })).toBe("An instructor took your pitch off the list. You're on a team already, so you don't have to rank anything.");
  });

  it("asks for a change when something is gone, only while votes are open", () => {
    expect(standing(both, voted, { ...fine, gone: true })).toBe("Your ranking is turned in, but something in it isn't on the list anymore. You can change it until Wednesday, February 3 at 5:00 PM.");
    expect(standing(closed, voted, { ...fine, gone: true })).not.toMatch(/anymore\. You can change/);
  });

  it("says that nothing is in yet, or that it's too late", () => {
    const noDate = { pitches: { until: null, open: true }, votes: { until: null, open: true } };
    expect(standing(noDate, nothing, fine)).toBe("Nothing is turned in yet. You can pitch until your next class starts, which has no date yet, and rank your choices until your next class starts, which has no date yet.");
    expect(standing(onlyVotes, nothing, fine)).toBe("Nothing is turned in yet. You can rank your choices until Wednesday, February 3 at 5:00 PM.");
    for (const has of [nothing, pitched]) expect(standing(closed, has, fine)).toBe("Rankings are closed, and you didn't rank any projects. Talk to your TA or instructor.");
    expect(standing(closed, nothing, { ...fine, excused: true })).toBe("Rankings are closed, and you didn't rank any projects.");
  });
});

it("says what's next once a pitch is saved or withdrawn", () => {
  expect(pitchSaved(true, false)).toMatch(/it's your project\.$/);
  expect(pitchSaved(false, false)).toMatch(/Now rank your choices\.$/);
  expect(pitchSaved(false, true)).toBe("Your pitch is saved.");
  expect(pitchSaved(true, false, true)).toMatch(/It's off the list until an instructor puts it back\.$/);
  expect(withdrawn(false, false)).toMatch(/Rank your choices to turn this homework in\.$/);
  expect(withdrawn(true, true)).toMatch(/leaves an empty place in your ranking/);
  expect(withdrawn(true, false)).toMatch(/Your ranking still counts\.$/);
});
