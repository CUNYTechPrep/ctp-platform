// Only for finding out why Safari takes long to load Python again. It goes out before this branch gets a PR.

import type { CheckReport, CheckResult } from "./checks";
import { createRunner } from "./client";
import type { RunnerLanguage } from "./protocol";

const LOOP = `while True:\n    pass\n`;
const PRINTS = `i = 0\nwhile True:\n    print("line", i)\n    i += 1\n`;
const LEFT = `import asyncio\n\nasync def later():\n    while True:\n        pass\n\nasyncio.ensure_future(later())\n`;
const TS_LOOP = `while (true) {}\n`;
const BUSY = `const from = performance.now();\nlet x = 0;\nfor (let i = 0; i < 300_000_000; i += 1) x = (x + i) | 0;\nconsole.log(Math.round(performance.now() - from));\n`;

export async function diagnose(what: string, onResult?: (result: CheckResult) => void): Promise<CheckReport> {
  const results: CheckResult[] = [];
  const runner = createRunner();
  let from = performance.now();
  let log: string[] = [];
  const note = (text: string) => log.push(`${((performance.now() - from) / 1000).toFixed(1)} ${text}`);
  const frames = new Map<unknown, number>();
  let frameCount = 0;
  const watcher = new MutationObserver((changes) => {
    for (const { addedNodes, removedNodes } of changes) {
      for (const node of Array.from(addedNodes)) if (node instanceof HTMLIFrameElement) {
        frameCount += 1;
        frames.set(node.contentWindow, frameCount);
        note(`frame ${frameCount} put up`);
      }
      for (const node of Array.from(removedNodes)) if (node instanceof HTMLIFrameElement) note("a frame taken down");
    }
  });
  watcher.observe(document.body, { childList: true });
  const hear = ({ source, data }: MessageEvent) => {
    const type = data?.type === "event" ? data.event.type : data?.type;
    if (type && type !== "output") note(`${frames.get(source) ?? "?"}:${type}`);
  };
  window.addEventListener("message", hear);

  const run = async (language: RunnerLanguage, code: string) => {
    const start = performance.now();
    let output = "";
    const { ended } = runner.run({ language, code }, (event) => {
      if (event.type === "output" && output.length < 200) output += event.text;
    });
    const end = await ended;
    return { end: end.status, output: output.trim(), s: ((performance.now() - start) / 1000).toFixed(1) };
  };
  const step = async (name: string, work: () => Promise<string>) => {
    from = performance.now();
    log = [];
    const detail = await work();
    const result = { name: `${results.length + 1} ${name}`, ok: true, detail: `${detail} [${log.join(", ")}]` };
    results.push(result);
    onResult?.(result);
  };
  const hello = (name: string) => step(name, async () => { const done = await run("python", `print("hello")\n`); return `${done.end} in ${done.s} s`; });
  const busy = () => step("fixed work", async () => `${(await run("typescript", BUSY)).output} ms`);
  const die = () => step("the frame dies, then Python", async () => {
    const frame = document.querySelector<HTMLIFrameElement>('iframe[title="Code runner"]')!;
    await new Promise((resolve) => { frame.onload = resolve; frame.src = "about:blank"; });
    note("dead");
    const done = await run("python", `print("hello")\n`);
    return `${done.end} in ${done.s} s`;
  });

  await hello("first run");
  await busy();
  if (what === "loops") for (const code of [LOOP, PRINTS, LEFT, LOOP]) {
    await step("a loop", async () => { const done = await run("python", code); return `${done.end} in ${done.s} s`; });
    await hello("after it");
  }
  if (what === "ts-loops") for (let i = 0; i < 4; i += 1) await step("a TypeScript loop", async () => { const done = await run("typescript", TS_LOOP); return `${done.end} in ${done.s} s`; });
  await busy();
  for (let i = 0; i < 3; i += 1) await die();
  await busy();
  await new Promise((resolve) => setTimeout(resolve, 20_000));
  await busy();
  await die();

  window.removeEventListener("message", hear);
  watcher.disconnect();
  runner.dispose();
  return { browser: navigator.userAgent, results, timings: [] };
}
