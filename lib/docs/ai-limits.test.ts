import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

import { DRAWINGS_A_DAY } from "../homework/describe-drawing";
import { HINT_TIERS } from "../homework/hint-rules";
import { HINTS_A_DAY } from "../homework/hints";
import { FEEDBACK_A_PROBLEM, MESSAGES_A_DAY, MESSAGES_A_PROBLEM } from "../homework/interview-state";
import { LOGS_A_DAY } from "../homework/read-log";

const page = (name: string) => readFileSync(`content/docs/${name}.mdx`, "utf8");
const WORDS: Record<number, string> = { 4: "four", 5: "five" };

it("the help page on limits has the numbers we use", () => {
  const limits = page("ai-limits");
  expect(limits).toContain(`**${HINTS_A_DAY} a day**, and ${WORDS[HINT_TIERS.length]} for each problem`);
  expect(limits).toContain(`toward the ${HINTS_A_DAY},`);
  expect(limits).toContain(`**${MESSAGES_A_PROBLEM} messages for each problem**, and **${MESSAGES_A_DAY} a day**`);
  expect(limits).toContain(`**${FEEDBACK_A_PROBLEM} for each problem**`);
  expect(limits).toContain(`**${LOGS_A_DAY} a day**, from **Send it`);
  expect(limits).toContain(`**${DRAWINGS_A_DAY} a day**, from **Draw it**`);
});

it("the pages about each kind of help say the same", () => {
  expect(page("interview-problems")).toContain(`${HINTS_A_DAY} a day this way`);
  expect(page("interview-problems")).toContain(`toward your ${HINTS_A_DAY} a day`);
  expect(page("interview-problems")).toContain(`${MESSAGES_A_PROBLEM} messages on a problem, and ${MESSAGES_A_DAY} a day`);
  expect(page("self-advocacy")).toContain(`${WORDS[LOGS_A_DAY]} times a day`);
  expect(page("drawings")).toContain(`${DRAWINGS_A_DAY} times a day`);
});
