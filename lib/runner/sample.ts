// A made-up problem for trying the runner. Real homework problems never go in
// this repo: it is public, and fellows work in it.

import type { RunnerLanguage, RunnerTests } from "./protocol";

export const SAMPLE_STARTER: Record<RunnerLanguage, string> = {
  typescript: `// Find the longest name on the guest list.
// If two names are the same length, keep the one that came first.
function longestName(names: string[]): string | null {
  let longest: string | null = null;
  for (const name of names) {
    // Your code here: when should longest change?
  }
  return longest;
}

console.log(longestName(["Ana", "Benjamin", "Cy"]));
`,
  python: `# Find the longest name on the guest list.
# If two names are the same length, keep the one that came first.
def longest_name(names):
    longest = None
    for name in names:
        # Your code here: when should longest change?
        pass
    return longest


print(longest_name(["Ana", "Benjamin", "Cy"]))
`,
};

export const SAMPLE_FINISHED: Record<RunnerLanguage, string> = {
  typescript: SAMPLE_STARTER.typescript.replace(
    "// Your code here: when should longest change?",
    "if (longest === null || name.length > longest.length) longest = name;",
  ),
  python: SAMPLE_STARTER.python.replace(
    `# Your code here: when should longest change?
        pass`,
    `if longest is None or len(name) > len(longest):
            longest = name`,
  ),
};

export const SAMPLE_TESTS: RunnerTests = {
  function: { typescript: "longestName", python: "longest_name" },
  params: ["names"],
  tests: [
    { name: "One name is longest", input: { names: ["Ana", "Benjamin", "Cy"] }, expected: "Benjamin" },
    { name: "Two names tie", note: "the first one stays", input: { names: ["Dee", "Eli", "Al"] }, expected: "Dee" },
    { name: "Nobody came", input: { names: [] }, expected: null },
  ],
};
