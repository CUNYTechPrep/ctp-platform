// The practice problem of the platform tour. It's made up, and nobody's work on it is sent or saved. The interviewer's answers are written here, so
// the tour never waits for an AI and uses none of anyone's messages for the day. Pure.

import { HELP_NOTE } from "../homework/help-note";
import { soundsLikeTrouble } from "../homework/reply-rules";
import type { RunnerLanguage, RunnerTests } from "../runner/protocol";

export const PRACTICE: { title: string; text: string; starters: Record<RunnerLanguage, string>; tests: RunnerTests; hint: string } = {
  title: "Seats on the ferry",
  text: "The ferry keeps a list with a word for each seat. Count how many seats someone could still sit in. A first version is there already, and one of the tests doesn't agree with it.",
  starters: {
    typescript: 'export function countFree(seats: string[]): number {\n  return seats.filter((seat) => seat !== "taken").length;\n}\n',
    python: 'def count_free(seats):\n    return len([seat for seat in seats if seat != "taken"])\n',
  },
  tests: {
    function: { typescript: "countFree", python: "count_free" },
    params: ["seats"],
    tests: [
      { name: "One of three is taken", input: { seats: ["free", "taken", "free"] }, expected: 2 },
      { name: "A ferry without seats", input: { seats: [] }, expected: 0 },
      { name: "One is broken", input: { seats: ["free", "broken", "free"] }, expected: 2 },
    ],
  },
  hint: "Read the test that fails. Which words can a seat have, apart from taken?",
};

const ANSWERS: { about: RegExp; say: string }[] = [
  { about: /broken|repair|damag/i, say: "Good catch. Nobody can sit in a broken seat, so it isn't free." },
  { about: /empty|no seats|zero|none|nothing/i, say: "A ferry without seats has zero free ones. The list can be empty." },
  { about: /word|value|kind|state|status|else|other|string/i, say: "A seat is free, taken or broken. There are no other words in the list." },
  { about: /fast|big|large|many|size|long|perform/i, say: "It's a small ferry, 200 seats at most. Write the version that's easy to read." },
];
/** What the practice interviewer says. It goes by the words in the question. Someone who may need a person sees where to get help, like in the real one. */
export const practiceReply = (question: string) => soundsLikeTrouble(question) ? HELP_NOTE : ANSWERS.find(({ about }) => about.test(question))?.say ?? "I'd ask about the seats themselves. What else could a seat be, apart from free and taken?";
