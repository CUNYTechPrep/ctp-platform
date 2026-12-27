import { describe, expect, it } from "vitest";

import { chatFile, drawingChatFile } from "./chat-file";
import { feedbackNote, type ChatLine } from "./interview-state";

const line = (position: number, kind: ChatLine["kind"], text: string, tier: number | null = null): ChatLine => ({ position, kind, text, tier });
const now = new Date(2027, 1, 3, 23, 30);

describe("chatFile", () => {
  it("puts down who said what, in order, the way it was written", () => {
    const lines = [line(1, "MESSAGE", "What if nobody\nis coming?"), line(2, "ANSWER", "Give back `null`."), line(5, "STUCK", "I'm stuck."), line(6, "HINT", "What do you hold first?", 2)];
    expect(chatFile({ title: "The longest name", lines, now })).toEqual({
      name: "interview-the-longest-name-2027-02-03.txt",
      text: `The longest name
Chat with the interviewer, downloaded 2027-02-03

You
What if nobody
is coming?

Interviewer
Give back \`null\`.

You
I'm stuck.

Hint 2 of 4: The idea to look at
What do you hold first?
`,
    });
  });

  it("has what was drawn under the reply", () => {
    const drawn = { answer: { changes: [], leftOut: false }, state: "open" as const, drawing: 0 };
    const text = (type: "tables" | "system" | "sequence") => chatFile({ title: "Photo wall", lines: [{ ...line(2, "ANSWER", "Here you go."), drawn }], type, now }).text;
    expect(text("system")).toContain("Interviewer\nHere you go.\n\nThere's nothing to draw in that yet. Say which pieces");
    expect(text("sequence")).toContain("Say who takes part");
    expect(text("tables")).toContain("Say which tables");
  });

  it("says under feedback that it isn't a grade", () => {
    expect(chatFile({ title: "The longest name", lines: [line(1, "FEEDBACK", "Your work\nKeep going.")], now }).text).toContain(`Feedback\nYour work\nKeep going.\n\n${feedbackNote("")}`);
  });

  it("makes a file name any computer takes", () => {
    expect(chatFile({ title: 'Who\'s "next"? A/B: 1', lines: [], now }).name).toBe("interview-who-s-next-a-b-1-2027-02-03.txt");
    expect(chatFile({ title: "¿?", lines: [], now }).name).toBe("interview-2027-02-03.txt");
  });
});

describe("drawingChatFile", () => {
  it("has what they asked for and what came of it", () => {
    const turns = [{ said: "a pets table", reply: ["- Add the table pets, with no columns yet", "It's in your drawing."] }];
    expect(drawingChatFile({ title: "Tables for a vet's office", turns, now })).toEqual({
      name: "drawing-tables-for-a-vet-s-office-2027-02-03.txt",
      text: `Tables for a vet's office
What you asked to draw, downloaded 2027-02-03

You
a pets table

Reply
- Add the table pets, with no columns yet
It's in your drawing.
`,
    });
  });
});
