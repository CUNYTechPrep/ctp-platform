import { expect, it } from "vitest";

import { codeQuestions, hasFollowUps, ownCode } from "./follow-ups";
import type { Question } from "./questions";

const pick: Question = { type: "choice", prompt: "PICK-PROMPT", options: ["PICK-ONE", "PICK-TWO"], several: false };
const code: Question = { type: "code", prompt: "Add up the prices.", starters: { python: { functionName: "total", code: "def total(prices):\n    pass" }, typescript: { functionName: "total", code: "function total() {}" } }, params: ["prices"], tests: [] };
const questions = [pick, code, code];
const written = { "1": { picked: [1] }, "2": { language: "python" as const, code: { python: "def total(prices):\n    return sum(prices)", typescript: "// old try" } }, "3": { language: "python" as const, code: { python: "def total(prices):  pass" } } };

it("is only for homework with code in it, never for a quiz", () => {
  expect(hasFollowUps({ kind: "QUESTIONS", quiz: false }, questions)).toBe(true);
  expect(hasFollowUps({ kind: "QUESTIONS", quiz: true }, questions)).toBe(false);
  expect(hasFollowUps({ kind: "QUESTIONS", quiz: false }, [pick])).toBe(false);
  expect(hasFollowUps({ kind: "CODE", quiz: false }, [])).toBe(false);
});

it("takes the code they wrote, and leaves out a starter nobody changed and what they picked", () => {
  expect(ownCode(questions, written)).toBe("Question 2, in Python:\ndef total(prices):\n    return sum(prices)");
  expect(ownCode(questions, { "1": { picked: [0] } })).toBe("");
});

it("never has the questions that are answered by picking", () => {
  expect(codeQuestions(questions)).toBe("Question 2:\nAdd up the prices.\n\nQuestion 3:\nAdd up the prices.");
  expect(`${codeQuestions(questions)}${ownCode(questions, written)}`).not.toContain("PICK");
});
