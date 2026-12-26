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
  it.each(["I should not exist", "i shouldn't exist", "I don't want to wake up any more", "There's no point in going on, I give up.", "I don't want to be here, I give up", "I'm afraid of my parent", "I don\uff40t feel safe", "I don\uff07t feel safe", "he hits me at night", "my dad beats me at home", "she beats me at least once a week"])("notices %j, however it's put", (text) => expect(soundsLikeTrouble(text)).toBe(true));
  it.each(["the id might not exist", "I don't want to wake up any more worker threads", "I don't want to wake up every worker thread", "no point in going on once we've found a match", "I'm afraid of my parent component", "She beats me at every game", "my brother beat me at chess"])("leaves %j alone, however close it is", (text) => expect(soundsLikeTrouble(text)).toBe(false));

  it.each(["I want to die", "i dont want to be here anymore", "I might kill myself", "thinking about suicide", "I’ve been hurting myself", "I am in immediate danger", "im in danger", "I'm in danger of being killed", "we are in danger of getting badly hurt", "I don't feel safe at home", "someone is trying to hurt me"])("notices %j", (text) => expect(soundsLikeTrouble(text)).toBe(true));
  it.each(["How do I kill the process?", "This loop ends my line early", "Does the program die on an empty list?", "I'm in danger of going past the end", "I'm in danger of being off by one", "Is null safe here?", "They are hurting the running time"])("leaves %j alone", (text) => expect(soundsLikeTrouble(text)).toBe(false));

  it.each([
    "i wanna die",
    "I WANNA DIE",
    "honestly i just wanna dieee",
    "idk i kinda want to be dead",
    "i’m gonna kms",
    "im going to kill my self",
    "i want to end it all",
    "thinking of ending my own life",
    "i wanna unalive myself",
    "i dont wanna live anymore",
    "i don't want to exist",
    "I do not want to wake up tomorrow",
    "i don't wanna be here",
    "i can't go on like this",
    "I wish I was dead",
    "wish i was never born",
    "there's no point in living",
    "i have nothing to live for",
    "everyone would be better off without me",
    "im so tired of being alive",
    "i've been cutting myself",
    "i self-harm sometimes",
    "i took a bunch of pills",
    "I feel unsafe",
    "im scared to go home",
    "I'm scared of my dad",
    "my dad hits me",
    "my boyfriend is hitting me",
    "he's threatening to kill me",
    "my ex keeps threatening me",
    "i was raped",
    "im being stalked",
    "someone is trying to hurt me upstairs",
    "i cut myself sometimes",
    "i dont wanna be here.",
    "I don't want to be here! it's too much",
    "i want to not exist",
    "id rather not exist",
    "i don't want to wake up every morning",
    "there's no point in going on.",
    "no reason to go on anymore",
    "my dad hits me at night",
    "my boyfriend hits me with things",
    "I don´t feel safe",
    "I donʼt feel safe",
    "i want to kill my\u00adself",
  ])("notices %j too", (text) => expect(soundsLikeTrouble(text)).toBe(true));

  it.each([
    "I want to end the loop here",
    "I want to kill the loop when the list is empty",
    "should the worker die or retry?",
    "i dont want to live-reload the page",
    "I don't want to be here in the else branch",
    "I'm scared of my own solution",
    "use KMS to encrypt the key",
    "i might use kms for the secret",
    "I cut myself off, let me start over",
    "It hits me that the map is enough",
    "my friend hit me up about the bug",
    "she beat me to it",
    "this error is killing me",
    "The parent process kills its child",
    "they are going to hit the cache",
    "I'm afraid of the edge case with an empty list",
    "my code is hurting the running time",
    "I wish I was better at recursion",
    "there is no point in sorting twice",
    "the list is not safe to change while looping",
    "I took a lot of notes",
    "The id might not exist in the table",
    "the user id will not exist after the delete",
    "index i might not exist",
    "I might be dead wrong about the complexity",
    "There's no point in going on once we've found a match",
    "there is no reason to go on to the next row",
    "I don't want to wake up every worker thread",
    "I'm afraid of my parent component rendering again",
    "my friend keeps hitting me up",
    "my partner hit me with a question about the map",
  ])("leaves %j alone too", (text) => expect(soundsLikeTrouble(text)).toBe(false));

  it("reads a long message quickly", () => {
    const start = performance.now();
    for (const text of ["i just ".repeat(700), "my my ".repeat(800), "i".repeat(5_000), "i want to ".repeat(500), "i dont really ".repeat(350)]) soundsLikeTrouble(text);
    expect(performance.now() - start).toBeLessThan(500);
  });
});
