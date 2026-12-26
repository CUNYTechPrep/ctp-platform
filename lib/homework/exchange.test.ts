import { describe, expect, it } from "vitest";

import { exchangeFrom, MAX_EXCHANGE_CHARS, type PickedTurn } from "./exchange";

const you = (said: string): PickedTurn => ({ who: "You", said });
const agent = (said: string): PickedTurn => ({ who: "Agent", said });
const LOG = "You: Add a search box.\n\nAgent: Done. I changed\nthe whole page.\n\nAgent: And the tests pass.\n\nYou: No, only touch the search file.\n\nAgent: Done.\n\nYou: Thanks.";

describe("exchangeFrom", () => {
  it("puts the turns together the way they go in the box", () => {
    expect(exchangeFrom([agent("And the tests pass."), you("You: No, only touch")], LOG)).toBe("Agent: And the tests pass.\n\nYou: No, only touch");
    expect(exchangeFrom([you("Add a search box."), agent("I changed the whole page.")], LOG)).toBe("You: Add a search box.\n\nAgent: I changed the whole page.");
  });

  it("says where turns were left out", () => {
    expect(exchangeFrom([you("Add a search box."), you("No, only touch the search file."), agent("Done.")], LOG)).toBe("You: Add a search box.\n\n[…]\n\nYou: No, only touch the search file.\n\nAgent: Done.");
  });

  it("takes the place where the turns are closest together", () => {
    expect(exchangeFrom([agent("Done."), you("Thanks.")], LOG)).toBe("Agent: Done.\n\nYou: Thanks.");
  });

  it("refuses what the log doesn't say: made-up words, another order, or the other one's words", () => {
    expect(exchangeFrom([you("Add a search box."), agent("Sorry.")], LOG)).toBeNull();
    expect(exchangeFrom([you("Thanks."), agent("And the tests pass.")], LOG)).toBeNull();
    expect(exchangeFrom([agent("Add a search box."), you("And the tests pass.")], LOG)).toBeNull();
  });

  it("refuses one side alone, too many turns, too much text and what's hidden", () => {
    expect(exchangeFrom([you("Add a search box.")], LOG)).toBeNull();
    expect(exchangeFrom([], LOG)).toBeNull();
    expect(exchangeFrom([you("a b"), agent("a b"), you("a b"), agent("a b"), you("a b")], "You: a b\n\nAgent: a b\n\nYou: a b\n\nAgent: a b\n\nYou: a b")).toBeNull();
    const long = "a".repeat(MAX_EXCHANGE_CHARS);
    expect(exchangeFrom([you("Go on."), agent(long)], `You: Go on.\n\nAgent: ${long}`)).toBeNull();
    expect(exchangeFrom([you("KEY=[hidden]"), agent("Saved.")], "You: KEY=[hidden]\n\nAgent: Saved.")).toBeNull();
  });

  it("reads pasted text that doesn't say who said what, in its order", () => {
    const pasted = "> add a search box\n\n⏺ Done, I changed the page.\n\n> no, only the search file";
    expect(exchangeFrom([agent("Done, I changed the page."), you("no, only the search file")], pasted)).toBe("Agent: Done, I changed the page.\n\nYou: no, only the search file");
    expect(exchangeFrom([you("no, only the search file"), agent("Done, I changed the page.")], pasted)).toBeNull();
    expect(exchangeFrom([you("no, only the search file")], pasted)).toBe("You: no, only the search file");
  });
});
