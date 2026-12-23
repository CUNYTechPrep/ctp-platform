// Runs /design-system/code-runner/checks of the built app in real browsers:
//
//   pnpm build:bundle && pnpm check:runner chrome firefox safari
//
// Needs each browser and its driver (chromedriver, geckodriver, safaridriver).
// CI has them on macOS: .github/workflows/runner-browsers.yml.

import { spawn } from "node:child_process";
import { appendFile, mkdir, writeFile } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";

import { BROWSERS, openBrowser } from "./webdriver.mjs";

const PORT = 8790;
const SITE = `http://localhost:${PORT}`;
const REPORT_DIR = "runner-report";

const asked = process.argv.slice(2);
const browsers = asked.length > 0 ? asked : BROWSERS;
for (const browser of browsers) if (!BROWSERS.includes(browser)) throw new Error(`Unknown browser ${browser}: use ${BROWSERS.join(", ")}`);

async function until(what, limitMs, check) {
  const end = Date.now() + limitMs;
  for (;;) {
    const value = await check().catch(() => undefined);
    if (value) return value;
    if (Date.now() > end) throw new Error(`Timed out waiting for ${what}`);
    await sleep(250);
  }
}

async function checkOne(browserName, port) {
  const browser = await openBrowser(browserName, port);
  try {
    await browser.open(`${SITE}/design-system/code-runner/checks?run`);
    // A page that crashes can't say how far it got, so keep what it last showed.
    let seen = "nothing";
    let problem = "none";
    const report = await until("the checks", 240_000, async () => {
      const page = await browser.evaluate(`return [document.getElementById("runner-report")?.textContent ?? null, document.querySelector("main").innerText]`).catch((error) => {
        problem = error.message;
        throw error;
      });
      seen = page[1];
      return page[0];
    }).catch((error) => {
      throw new Error(`${error.message}. The page last showed: ${seen}. The browser's last error: ${problem}`);
    });
    const { results, timings } = JSON.parse(report);
    const shot = (name) => browser.screenshot().then((image) => writeFile(`${REPORT_DIR}/${browserName}-${name}.png`, image));
    await shot("checks");
    results.push(await checkCodeBox(browser));
    await shot("code-box");
    return { name: browser.name, results, timings };
  } finally {
    await browser.close();
  }
}

/** Uses the code box the way a fellow does: types, switches language and back, runs, and runs the tests. */
async function checkCodeBox(browser) {
  const name = "Code box: both drafts survive a switch, and Run and Run tests work";
  const text = () => browser.evaluate(`return document.querySelector(".cm-content")?.textContent ?? ""`);
  const press = (label) => browser.evaluate(`[...document.querySelectorAll("main button")].find((button) => button.textContent.trim() === arguments[0]).click()`, label);
  const pick = async (language, start) => {
    await browser.click(`[data-language="${language}"]`);
    await until(`the ${language} draft`, 5_000, async () => (await text()).includes(start));
  };
  const says = (words) => until(`"${words}"`, 60_000, async () => (await browser.evaluate(`return document.querySelector("main [role=status]").textContent`)).includes(words));
  try {
    await browser.open(`${SITE}/design-system/code-runner`);
    await until("the code box", 15_000, async () => (await text()).includes("function longestName"));
    await browser.type(".cm-content", "// typed here ");
    await until("typing", 5_000, async () => (await text()).includes("// typed here"));
    await pick("python", "def longest_name");
    if ((await text()).includes("typed here")) throw new Error("the TypeScript draft showed under Python");
    await press("Run");
    await says("Finished.");
    await press("Run tests");
    await says("1 of 3 tests pass.");
    await pick("typescript", "// typed here");
    await press("Run tests");
    await says("1 of 3 tests pass.");
    return { name, ok: true, detail: "typed, switched to Python and back, ran both" };
  } catch (error) {
    return { name, ok: false, detail: error.message };
  }
}

function toMarkdown({ name, results, timings }) {
  const cell = (text) => text.replaceAll("|", "\\|").replaceAll("\n", " ");
  return [
    `### ${name}`,
    "",
    "| | Check | What happened |",
    "| --- | --- | --- |",
    ...results.map((r) => `| ${r.ok ? "✅" : "❌"} | ${cell(r.name)} | ${cell(r.detail)} |`),
    "",
    "| Timing | ms |",
    "| --- | --- |",
    ...timings.map((t) => `| ${cell(t.name)} | ${t.ms} |`),
    "",
  ].join("\n");
}

await mkdir(REPORT_DIR, { recursive: true });
const server = spawn("pnpm", ["exec", "wrangler", "dev", "--config", "dist/server/wrangler.json", "--port", String(PORT)], { stdio: "ignore", detached: true });
let failed = false;
try {
  await until("the built app", 60_000, async () => (await fetch(`${SITE}/runner/frame`)).ok);
  // One at a time, so the timings don't slow each other down.
  for (const [index, browserName] of browsers.entries()) {
    let text;
    try {
      const report = await checkOne(browserName, 9515 + index);
      await writeFile(`${REPORT_DIR}/${browserName}.json`, JSON.stringify(report, null, 2));
      if (report.results.some((result) => !result.ok)) failed = true;
      text = toMarkdown(report);
    } catch (error) {
      failed = true;
      text = `### ${browserName}\n\n❌ ${error.message}\n`;
    }
    console.log(text);
    if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, `${text}\n`);
  }
} finally {
  process.kill(-server.pid);
}
process.exit(failed ? 1 : 0);
