import { describe, expect, it } from "vitest";

import { PRACTICE, practiceReply } from "./practice";

describe("the practice problem", () => {
  it("starts with a version that one test doesn't agree with", () => {
    const count = new Function(`${PRACTICE.starters.typescript.replace("export ", "").replaceAll(": string[]", "").replace(": number", "")} return countFree;`)() as (seats: string[]) => number;
    expect(PRACTICE.tests.tests.map(({ input, expected }) => count(input.seats as string[]) === expected)).toEqual([true, true, false]);
  });
  it("has an interviewer who always says something, without giving the code away", () => {
    expect(practiceReply("Does a broken seat count?")).toContain("broken");
    expect(practiceReply("Can the list be empty?")).toContain("zero");
    expect(practiceReply("What are the other words?")).toContain("free, taken or broken");
    expect(practiceReply("hm")).toContain("What else could a seat be");
  });
});
