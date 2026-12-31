#!/usr/bin/env node
// Smoke tests: does the platform start, and do the pages that a class needs
// work? About 20 checks in a real browser, against the built Worker (dist/, from
// `pnpm build:bundle`). What they are is in checks.mjs. See docs/tests.md.
//
//   pnpm smoke

import { randomUUID } from "node:crypto";
import { mkdirSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

import { launchChromium, visit } from "../page-gate/browse.mjs";
import { judgePage } from "../page-gate/checks.mjs";
import { COMBOS, SEEDED_WORK } from "../page-gate/config.mjs";
import { checkSeed, closeSessions, connect, fillClasses, fillWork, findSeededWork, gateUserAgent, openSessions, removeStaleGateSessions } from "../page-gate/database.mjs";
import { loadLocalEnv } from "../page-gate/env.mjs";
import { bundleProblem } from "../page-gate/freshness.mjs";
import { freePort, logTail, startWorker } from "../page-gate/worker.mjs";
import { CHECKS, HOMEWORK, PEOPLE, readingIt } from "./checks.mjs";
import { findDoer, findWork, removeWork } from "./database.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const reportDir = join(root, "page-gate-report", "smoke");
const AT_ONCE = 4;
/** How long something may take to come up on a page. */
const WAIT_MS = 15_000;
/** One missing script can give a hundred lines. */
const MOST_REASONS = 5;

const label = ({ who, path }) => `${PEOPLE.find(({ id }) => id === who)?.label ?? "fellow doing homework"}  ${path}`;

async function main() {
  const started = Date.now();
  loadLocalEnv(root);
  const problem = bundleProblem(root);
  if (problem) throw new Error(problem);
  const { DATABASE_URL: databaseUrl, BETTER_AUTH_SECRET: secret } = process.env;
  if (!databaseUrl || !secret) throw new Error("DATABASE_URL and BETTER_AUTH_SECRET have to be set. See docs/page-error-gate.md.");
  rmSync(reportDir, { recursive: true, force: true });
  mkdirSync(reportDir, { recursive: true });
  const logPath = join(reportDir, "worker.log");

  const client = await connect(databaseUrl);
  let [sessions, worker, browser, doer] = [null, null, null, null];
  const failed = [];
  try {
    await removeStaleGateSessions(client);
    // TEMPORARY, taken out in the next commit: a database that was seeded eight days ago.
    await client.query(`update class_sessions set "startsAt" = "startsAt" - interval '8 days'`);
    doer = await findDoer(client, HOMEWORK.slug);
    const people = [...PEOPLE, { id: "doer", email: doer.email }];
    const users = await checkSeed(client, people, []);
    const checks = await fillClasses(client, fillWork(CHECKS, await findSeededWork(client, SEEDED_WORK)));
    sessions = await openSessions(client, people, users, secret, gateUserAgent(randomUUID()));
    worker = await startWorker({ root, port: await freePort(), logPath, databaseUrl, secret });
    browser = await launchChromium(chromium, process.env.PAGE_GATE_CHROMIUM || undefined);

    const { scheme, ...size } = COMBOS["desktop-light"];
    const run = async (check) => {
      const context = await browser.newContext({ viewport: size, colorScheme: scheme });
      context.setDefaultTimeout(WAIT_MS);
      try {
        const session = sessions.get(check.who);
        if (session) await context.addCookies([{ name: session.cookieName, value: session.cookieValue, url: worker.origin }]);
        const { ok, reasons } = await visit(context, {
          origin: worker.origin,
          path: check.path,
          act: async (tab) => {
            for (const see of check.sees) await see(tab);
          },
          judge: (obs) => {
            // The router ends the request itself when it has the new version of a page. Anything else that breaks off still counts.
            obs.failedRequests = obs.failedRequests.filter((failure) => !/[?&]_rsc=\S+ \(net::ERR_ABORTED\)$/.test(failure));
            const { reasons } = judgePage({ expect: check.expect, scheme, obs });
            if (obs.actError) reasons.unshift(`something is missing or didn't work: ${obs.actError}`);
            return { ok: reasons.length === 0, reasons };
          },
          screenshotPath: join(reportDir, `${check.who}-${check.path.replace(/[^a-z0-9]+/gi, "-")}.png`),
        });
        console.log(`${ok ? "ok   " : "FAIL "} ${label(check)}`);
        for (const reason of reasons.slice(0, MOST_REASONS)) console.log(`        ${reason}`);
        if (reasons.length > MOST_REASONS) console.log(`        and ${reasons.length - MOST_REASONS} more`);
        if (!ok) failed.push(check);
      } finally {
        await context.close();
      }
    };

    const waiting = [HOMEWORK, ...checks];
    await Promise.all(Array.from({ length: AT_ONCE }, async () => {
      for (let check = waiting.shift(); check; check = waiting.shift()) await run(check);
    }));
    // Without what they turned in, there's nothing for the TA to read.
    if (!failed.includes(HOMEWORK)) await run(readingIt(doer.name, await findWork(client, HOMEWORK.slug, doer.id)));
  } catch (error) {
    if (worker) error.message += `\n${logTail(logPath, 20)}`;
    throw error;
  } finally {
    await browser?.close().catch(() => {});
    await worker?.stop();
    // Each is tried, whatever happens to the one before it. A connection that stays open keeps the command from ending.
    const cleanup = [() => doer && removeWork(client, HOMEWORK.slug, doer.id), () => sessions && closeSessions(client, sessions), () => client.end()];
    for (const step of cleanup) {
      try {
        await step();
      } catch (error) {
        console.error(`\nSMOKE TESTS FAILED: cleaning up didn't work: ${error.message}`);
        process.exitCode = 1;
      }
    }
  }
  if (failed.length) process.exitCode = 1;
  else if (process.exitCode) return;
  console.log(failed.length ? `\nSMOKE TESTS FAILED: ${failed.length} of ${CHECKS.length + 2}. Screenshots and the Worker's log are in page-gate-report/smoke/.` : `\nSmoke tests passed in ${Math.round((Date.now() - started) / 1000)} s.`);
}

main().catch((error) => {
  console.error(`The smoke tests couldn't run: ${error.message}`);
  process.exitCode = 1;
});
