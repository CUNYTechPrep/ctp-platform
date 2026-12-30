import { describe, expect, it } from "vitest";

import { standing } from "./standing";

const open = { pitches: { until: "2027-02-01T22:00:00Z", open: true }, votes: { until: "2027-02-03T22:00:00Z", open: true } };
const onlyVotes = { ...open, pitches: { ...open.pitches, open: false } };
const closed = { ...onlyVotes, votes: { ...open.votes, open: false } };
const fine = { gone: false, excused: false };

describe("the line at the top", () => {
  it("says what's turned in and until when it can change", () => {
    expect(standing(open, "vote", fine)).toBe("Your vote is turned in. You can change it until Wednesday, February 3 at 5:00 PM.");
    expect(standing(onlyVotes, "vote", fine)).toBe("Your vote is turned in. You can change it until Wednesday, February 3 at 5:00 PM.");
    expect(standing(closed, "vote", fine)).toBe("Your vote is turned in. Votes are closed, so it can't change anymore.");
    expect(standing(open, "pitch", fine)).toBe("Your pitch is turned in. You can change it until Monday, February 1 at 5:00 PM.");
    // Votes are still open, and that's nothing for someone who pitched.
    for (const dates of [onlyVotes, closed]) expect(standing(dates, "pitch", fine)).toBe("Your pitch is turned in. Pitches are closed, so it can't change anymore.");
  });

  it("asks for another pick, only while votes are open", () => {
    expect(standing(open, "vote", { ...fine, gone: true })).toBe("Your vote is turned in, but something you picked isn't on the list anymore. You can pick again until Wednesday, February 3 at 5:00 PM.");
    expect(standing(closed, "vote", { ...fine, gone: true })).not.toMatch(/pick again/);
  });

  it("says that nothing is in yet, or that it's too late", () => {
    const noDate = { pitches: { until: null, open: true }, votes: { until: null, open: true } };
    expect(standing(noDate, null, fine)).toBe("Nothing is turned in yet. You can pitch until your next class starts, which has no date yet, or vote until your next class starts, which has no date yet.");
    expect(standing(onlyVotes, null, fine)).toMatch(/^Nothing is turned in yet\. Pitches are closed, and you can vote until/);
    expect(standing(closed, null, fine)).toMatch(/Talk to your TA or instructor\.$/);
    expect(standing(closed, null, { ...fine, excused: true })).toBe("Pitches and votes are closed, and you have neither.");
  });
});
