// pnpm brainstorm:score: how well a method finds duplicates and what waits for what, on made-up issues (docs/brainstorm.md).
// To try your own, write it next to `byWords` in lib/brainstorm/score.ts and add it to METHODS.

import { readFileSync } from "node:fs";

import { acrossTeams, byWords, examplesSchema, score, type Method, type Pair } from "../../lib/brainstorm/score";

const METHODS: Record<string, Method> = { "By words (the baseline)": byWords };

const examples = examplesSchema.parse(JSON.parse(readFileSync(new URL("../../examples/brainstorm/issues.json", import.meta.url), "utf8")));
const { issues } = examples;
const title = (id: string) => issues.find((issue) => issue.id === id)?.title ?? id;
const percent = (share: number | null) => (share === null ? "none" : `${Math.round(share * 100)}%`);
const rows = (pairs: Pair[], between: string) => pairs.map(([a, b]) => `    ${title(a)} ${between} ${title(b)}`);

for (const [name, method] of Object.entries(METHODS)) {
  const found = await method(issues);
  console.log(`\n${name}`);
  for (const [kind, what, between] of [["same", "The same", "="], ["waits", "Waits for", "->"]] as const) {
    const all = score(found[kind], examples[kind], kind === "waits");
    const across = score(acrossTeams(found[kind], issues), acrossTeams(examples[kind], issues), kind === "waits");
    console.log(`  ${what}: precision ${percent(all.precision)}, recall ${percent(all.recall)} (${all.right} of ${all.answers} found, ${all.wrong.length} wrong). Between teams: ${across.right} of ${across.answers}`);
    if (all.missed.length > 0) console.log(["    Missed:", ...rows(all.missed, between)].join("\n"));
    if (all.wrong.length > 0) console.log(["    Wrong:", ...rows(all.wrong, between)].join("\n"));
  }
}
