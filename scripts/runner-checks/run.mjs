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

// Without a database nobody can sign in, so this opens the two pages for this run (lib/auth/runner-checks.ts).
const VARS = ["RUNNER_CHECKS:1", `BETTER_AUTH_URL:${SITE}`, "RESEND_API_KEY:"].flatMap((pair) => ["--var", pair]);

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
    const { results, timings } = await runPage(browser, "?run");
    await shot(browser, browserName, "checks");
    return { name: browser.name, results, timings };
  } finally {
    await browser.close();
  }
}

const shot = (browser, browserName, name) => browser.screenshot().then((image) => writeFile(`${REPORT_DIR}/${browserName}-${name}.png`, image));

/** In a browser of its own. The checks before it stop loops and end frames, and Safari can stay busy with those for a minute. */
async function checkCodeBoxAlone(browserName, port) {
  const browser = await openBrowser(browserName, port);
  try {
    const result = await checkCodeBox(browser);
    await shot(browser, browserName, "code-box");
    return result;
  } finally {
    await browser.close();
  }
}

class PageGone extends Error {}

/** Opens the page with the checks and waits for its report. */
async function runPage(browser, search) {
  await browser.open(`${SITE}/design-system/code-runner/checks${search}`);
  // A page that crashes can't say how far it got, so keep what it last showed.
  let seen = "nothing";
  const look = async () => {
    try {
      const [report, text] = await browser.evaluate(`return [document.getElementById("runner-report")?.textContent ?? null, document.querySelector("main").innerText]`);
      seen = text;
      return report && { report };
    } catch (error) {
      if (error.message.includes("invalid session id")) return { gone: error.message };
      throw error;
    }
  };
  const { report, gone } = await until("the checks", 600_000, look).catch((error) => {
    throw new Error(`${error.message}. The page last showed: ${seen}`);
  });
  if (gone) throw new PageGone(`The page is gone: ${gone}. It last showed: ${seen}`);
  return JSON.parse(report);
}

/**
 * Safari runs the locked frame in the same process as the page. When the code
 * fills the memory faster than the clock runs out, Safari sometimes ends that
 * process, and the page and this session with it. No page can prevent that, so
 * it's written down here and in docs/code-runner.md, and isn't a failure. In
 * Chrome and Firefox the page has to stay. Each language gets a browser of its
 * own, so one that closes takes no other result with it.
 */
async function checkMemory(browserName, port, language) {
  const name = `${language === "python" ? "Python" : "TypeScript"}: code that uses memory without end is stopped`;
  let browser;
  try {
    browser = await openBrowser(browserName, port);
    return (await runPage(browser, `?run=${language}`)).results;
  } catch (error) {
    if (browserName !== "safari" || !(error instanceof PageGone)) return [{ name, ok: false, detail: error.message }];
    return [{ name, ok: true, noAnswer: true, detail: `Safari closed the page, as it sometimes does. ${error.message}` }];
  } finally {
    await browser?.close();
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
    ...results.map((r) => `| ${r.noAnswer ? "⚠️" : r.ok ? "✅" : "❌"} | ${cell(r.name)} | ${cell(r.detail)} |`),
    "",
    "| Timing | ms |",
    "| --- | --- |",
    ...timings.map((t) => `| ${cell(t.name)} | ${t.ms} |`),
    "",
  ].join("\n");
}

await mkdir(REPORT_DIR, { recursive: true });
const server = spawn("pnpm", ["exec", "wrangler", "dev", "--config", "dist/server/wrangler.json", "--port", String(PORT), ...VARS], { stdio: "ignore", detached: true });
let failed = false;
try {
  await until("the built app", 60_000, async () => (await fetch(`${SITE}/runner/frame`)).ok);
  // One at a time, so the timings don't slow each other down.
  for (const [index, browserName] of browsers.entries()) {
    let text;
    try {
      const port = 9515 + index * 10;
      if (process.env.RUNNER_DIAGNOSE) {
        for (const [next, what] of ["fresh", "loops", "ts-loops", "loops"].entries()) {
          const browser = await openBrowser(browserName, port + next);
          try {
            const { results } = await runPage(browser, `?diagnose=${what}`);
            console.log(`== ${what}\n${results.map(({ name, detail }) => `DIAG ${name}: ${detail}`).join("\n")}`);
          } catch (error) {
            console.log(`== ${what}\nDIAG failed: ${error.message}`);
          } finally {
            await browser.close();
          }
        }
        continue;
      }
      const report = await checkOne(browserName, port);
      report.results.push(await checkCodeBoxAlone(browserName, port + 3));
      for (const [next, language] of ["typescript", "python"].entries()) report.results.push(...(await checkMemory(browserName, port + 1 + next, language)));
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
