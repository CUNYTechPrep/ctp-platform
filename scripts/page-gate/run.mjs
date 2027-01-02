// The page-error gate. runGate() checks that the expectation tables cover the
// routes under app/, starts the built Worker, signs in each viewer (test
// sessions, see database.mjs), visits every page in Chromium for each viewer
// and viewport/theme, checks every route handler's status, and stops everything
// it started. Results are returned; the CLI (scripts/verify-pages.mjs) prints
// and exits.

import { randomUUID } from "node:crypto";
import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright";

import { COMBOS, SEEDED_WORK, VIEWERS, REQUIRED_PROFILES } from "./config.mjs";
import { buildApiJobs, buildPageJobs, discoverRoutes, markForAxe, takePart, validateExpectations } from "./discover.mjs";
import { UNKNOWN_URL } from "./expect.mjs";
import { axeReasons, findProblems } from "./axe.mjs";
import { judgeApi, judgePage } from "./checks.mjs";
import { judgeCrowd, openAtOnce } from "./crowd.mjs";
import { launchChromium, visit } from "./browse.mjs";
import { checkSeed, closeSessions, connect, fillClasses, fillSections, fillUsers, fillWork, findSeededWork, gateUserAgent, openSessions, removeStaleGateSessions } from "./database.mjs";
import { writeReport } from "./report.mjs";
import { freePort, logTail, startWorker } from "./worker.mjs";

/** Runs async task functions with at most `limit` in flight. */
async function runPool(tasks, limit) {
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, tasks.length) }, async () => {
    while (next < tasks.length) {
      const task = tasks[next++];
      await task();
    }
  });
  await Promise.all(workers);
}

function safeName(text) {
  return text.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase();
}

/** A setup failure: the gate could not run, so nothing was checked. */
export class GateSetupError extends Error {}

/**
 * options:
 *   root          repo root (or the self-test copy); app/ and dist/ live here
 *   pages, apis   expectation tables
 *   include       (pattern) => boolean, to limit the run to some routes
 *   crowd         the page a whole class opens at once (crowd.mjs), if any
 *   part          { number, of }: only this part of the checks (discover.mjs). The first also has the crowd
 *   only          substring; keeps checks whose route, name or path contains it
 *   reportDir     where report.txt, report.json, screenshots and worker.log go
 *   concurrency   browser contexts in flight
 *   chromium      optional Chromium executable path
 *   databaseUrl, secret   default to process.env
 *   log           progress printer
 */
export async function runGate(options) {
  const started = Date.now();
  const {
    root,
    pages,
    apis,
    crowd = null,
    include = () => true,
    only = "",
    part = { number: 1, of: 1 },
    reportDir,
    concurrency = 4,
    chromium: chromiumPath,
    log = () => {},
  } = options;
  const databaseUrl = options.databaseUrl ?? process.env.DATABASE_URL;
  const secret = options.secret ?? process.env.BETTER_AUTH_SECRET;
  if (!databaseUrl) throw new GateSetupError("DATABASE_URL is not set. Copy .env.example to .env and point it at local Postgres.");
  if (!secret) throw new GateSetupError("BETTER_AUTH_SECRET is not set. Add it to .dev.vars (see .dev.vars.example).");

  const discovered = discoverRoutes(join(root, "app"));
  const pageRoutes = discovered.pages.filter((r) => include(r.pattern));
  const apiRoutes = discovered.apis.filter((r) => include(r.pattern));
  const pageTable = Object.fromEntries(
    Object.entries(pages).filter(([key]) => key === UNKNOWN_URL || include(key)),
  );
  const apiChecks = apis.filter((check) => include(check.route));

  const problems = validateExpectations({ pageRoutes, apiRoutes, pages: pageTable, apis: apiChecks, combos: COMBOS });
  if (problems.length) {
    throw new GateSetupError(`the expectation tables do not match the routes under app/:\n  - ${problems.join("\n  - ")}`);
  }

  const matches = (text) => !only || text.includes(only);
  let pageJobs = takePart(markForAxe(buildPageJobs(pageTable)).filter((job) => matches(`${job.route} ${job.name} ${job.path}`)), part);
  const apiJobs = takePart(buildApiJobs(apiChecks).filter((job) => matches(`${job.method} ${job.path}`)), part);

  const crowdJob = crowd && part.number === 1 && matches(`${crowd.route} ${crowd.path} crowd`) ? crowd : null;

  if (pageJobs.length + apiJobs.length === 0 && !crowdJob) {
    throw new GateSetupError(`no checks match${only ? ` --only "${only}"` : ""}; nothing would be verified`);
  }

  rmSync(reportDir, { recursive: true, force: true });
  mkdirSync(reportDir, { recursive: true });
  const screenshotDir = join(reportDir, "screenshots");
  const workerLog = join(reportDir, "worker.log");

  const client = await connect(databaseUrl);
  let sessions = null;
  let worker = null;
  let browser = null;
  const results = [];
  let runError = null;
  let cleanupError = null;
  try {
    await removeStaleGateSessions(client);
    const users = await checkSeed(client, VIEWERS, REQUIRED_PROFILES);
    pageJobs = await fillSections(client, await fillClasses(client, await fillUsers(client, fillWork(pageJobs, await findSeededWork(client, SEEDED_WORK)))));
    sessions = await openSessions(client, VIEWERS, users, secret, gateUserAgent(randomUUID()));

    log("starting the built Worker");
    worker = await startWorker({ root, port: await freePort(), logPath: workerLog, databaseUrl, secret });

    browser = await launchChromium(chromium, chromiumPath);

    const sessionFor = (viewerId) => sessions.get(viewerId) ?? null;
    const newContext = async (viewerId, viewport) => {
      const context = await browser.newContext(viewport);
      const session = sessionFor(viewerId);
      if (session) {
        await context.addCookies([{ name: session.cookieName, value: session.cookieValue, url: worker.origin }]);
      }
      return context;
    };

    // Route handlers: status codes, one context per viewer.
    const apiByViewer = new Map();
    for (const job of apiJobs) {
      if (!apiByViewer.has(job.viewer)) apiByViewer.set(job.viewer, []);
      apiByViewer.get(job.viewer).push(job);
    }
    for (const [viewerId, jobs] of apiByViewer) {
      const context = await newContext(viewerId, {});
      try {
        for (const job of jobs) {
          const base = { kind: "api", route: job.route, method: job.method, path: job.path, viewer: viewerId };
          if (job.expect.kind === "skip") {
            results.push({ ...base, ok: true, skipped: true, reason: job.expect.reason, reasons: [] });
            continue;
          }
          let status = null;
          let robots = null;
          let error = null;
          try {
            const response = await context.request.fetch(`${worker.origin}${job.path}`, {
              method: job.method,
              headers: { origin: worker.origin },
              failOnStatusCode: false,
              maxRedirects: 0,
              timeout: 15000,
            });
            status = response.status();
            robots = response.headers()["x-robots-tag"] ?? null;
          } catch (e) {
            error = e.message.split("\n")[0];
          }
          results.push({ ...base, status, ...judgeApi({ expect: job.expect, status, error, robots }) });
        }
      } finally {
        await context.close();
      }
    }

    // Pages: one context per viewer and viewport/theme, pages visited in turn.
    const groups = new Map();
    for (const job of pageJobs) {
      const key = `${job.viewer}|${job.combo}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(job);
    }
    let axeMs = 0;
    const tasks = [...groups.values()].map((group) => async () => {
      const combo = group[0].combo;
      const scheme = COMBOS[combo].scheme;
      const context = await newContext(group[0].viewer, {
        viewport: { width: COMBOS[combo].width, height: COMBOS[combo].height },
        colorScheme: scheme,
      });
      try {
        for (const job of group) {
          if (job.expect.kind === "skip") {
            results.push({ kind: "page", route: job.route, name: job.name, path: job.path, viewer: job.viewer, combo, ok: true, skipped: true, reason: job.expect.reason, reasons: [] });
            continue;
          }
          const shot = join(screenshotDir, `${safeName(`${job.route}-${job.name}-${job.viewer}-${combo}`)}.png`);
          let problems = [];
          const { ok, reasons, obs } = await visit(context, {
            origin: worker.origin,
            path: job.path,
            act: job.axe
              ? async (tab) => {
                  const from = Date.now();
                  problems = await findProblems(tab, scheme);
                  axeMs += Date.now() - from;
                }
              : undefined,
            judge: (o) => {
              const { reasons } = judgePage({ expect: job.expect, scheme, obs: o });
              if (o.actError) reasons.push(`the accessibility check couldn't run: ${o.actError}`);
              reasons.push(...axeReasons(problems));
              return { ok: reasons.length === 0, reasons };
            },
            screenshotPath: shot,
          });
          results.push({
            kind: "page",
            route: job.route,
            name: job.name,
            path: job.path,
            viewer: job.viewer,
            combo,
            ok,
            reasons,
            finalStatus: obs.finalStatus,
            screenshot: !ok ? shot : undefined,
          });
          log(`${ok ? "ok  " : "FAIL"} ${job.route} [${job.name}] ${job.viewer} ${combo}`);
        }
      } finally {
        await context.close();
      }
    });
    await runPool(tasks, concurrency);
    log(`accessibility: ${pageJobs.filter(({ axe }) => axe).length} pages, ${(axeMs / 1000).toFixed(1)} s, spread over ${concurrency} at once`);

    // Last, and alone, so the number of people is the only thing it depends on.
    if (crowdJob) {
      const { route, path, heading, viewer, size } = crowdJob;
      const { cookieName, cookieValue } = sessionFor(viewer);
      const answers = await openAtOnce(`${worker.origin}${path}`, { size, heading, cookie: `${cookieName}=${cookieValue}` });
      results.push({ kind: "crowd", route, path, viewer, size, ...judgeCrowd(answers) });
    }
  } catch (error) {
    if (worker) error.message += `\n${logTail(workerLog, 20)}`;
    runError = error;
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (worker) await worker.stop();
    // Every session row is tried; a failure is kept and reported below, not thrown from here.
    if (sessions) cleanupError = await closeSessions(client, sessions).then(() => null, (error) => error);
    await client.end().catch(() => {});
  }
  if (runError) {
    if (cleanupError) runError.message += `\n${cleanupError.message}`;
    throw runError;
  }
  // A failed cleanup fails the gate even when every page passed.
  if (cleanupError) results.push({ kind: "cleanup", ok: false, reasons: [cleanupError.message] });

  results.sort((a, b) => `${a.kind}${a.route}${a.name ?? ""}${a.viewer}${a.combo ?? ""}`.localeCompare(`${b.kind}${b.route}${b.name ?? ""}${b.viewer}${b.combo ?? ""}`));
  const meta = {
    elapsedMs: Date.now() - started,
    pageRoutes: pageRoutes.length,
    apiRoutes: apiRoutes.length,
    worker: worker.origin,
  };
  const text = writeReport(reportDir, results, meta);
  const failed = results.filter((r) => !r.ok && !r.skipped).length;
  return { ok: failed === 0, failed, results, meta, text };
}
