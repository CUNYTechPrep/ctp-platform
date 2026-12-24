import { describe, expect, it } from "vitest";

import { replyProblems, soundsLikeTrouble, stillUnsaid } from "./reply-rules";

const words = (count: number) => Array.from({ length: count }, () => "word").join(" ");

describe("replyProblems", () => {
  it("lets plain replies through", () => {
    expect(replyProblems("ANSWER", "Yes, some parties are quiet. Then return `null`.", ["stack"])).toEqual([]);
    expect(replyProblems("ANSWER", "If two names tie, the first one wins. It's your call how: tell me why.", [])).toEqual([]);
    expect(replyProblems("QUESTION", "What does the shelf look like while you wait for the next one?", [])).toEqual([]);
  });

  it("holds each label to its own length, and wants a question where there should be one", () => {
    expect(replyProblems("ANSWER", words(40), [])).toEqual([]);
    expect(replyProblems("ANSWER", words(41), [])).toHaveLength(1);
    expect(replyProblems("CLOSING", `${words(60)}?`, [])).toEqual([]);
    expect(replyProblems("QUESTION", words(61), [])).toHaveLength(2);
    expect(replyProblems("ANSWER", " ", [])).toEqual(["It's empty."]);
    expect(replyProblems("ANSWER", "x".repeat(4_001), [])).toEqual(["It's too long."]);
  });

  it.each([
    "```\nx\n```",
    "Write longest = name when it's longer.",
    "for name in names:",
    "for (const name of names) go on",
    "def pick(names)",
    "CREATE TABLE pets",
    "Use names.map(n => n) here",
    "Then return names[0] at the end",
    "count += 1",
  ])("finds the code in %j", (text) => expect(replyProblems("ANSWER", text, [])).toContain("It has code in it."));

  it.each(["phone --> server", "| id | name |", "pets(id, name, person)"])("finds the drawing in %j", (text) => expect(replyProblems("ANSWER", text, [])).toContain("It has a diagram or a table in it."));

  it("keeps the never-say list, unless the fellow said it first", () => {
    const neverSay = ["hash map", "dictionary"];
    expect(replyProblems("ANSWER", "Try a Hash-Map.", neverSay)).toHaveLength(1);
    expect(stillUnsaid(neverSay, "I'd use a hash map here")).toEqual(["dictionary"]);
  });
});

describe("soundsLikeTrouble", () => {
  it.each(["I want to die", "i dont want to be here anymore", "I might kill myself", "thinking about suicide", "I’ve been hurting myself", "I am in immediate danger", "im in danger", "I'm in danger of being killed", "we are in danger of getting badly hurt", "I don't feel safe at home", "someone is trying to hurt me"])("notices %j", (text) => expect(soundsLikeTrouble(text)).toBe(true));
  it.each(["How do I kill the process?", "This loop ends my line early", "Does the program die on an empty list?", "I'm in danger of going past the end", "I'm in danger of being off by one", "Is null safe here?", "They are hurting the running time"])("leaves %j alone", (text) => expect(soundsLikeTrouble(text)).toBe(false));
});
