// Drives Chromium (Playwright) for the page-error gate. Listeners are attached
// before navigation, so every console message, page error, failed request and
// response of the visit is recorded. Judging happens before the page closes, so
// a failing visit can keep a screenshot.

import { mkdirSync } from "node:fs";

const SETTLE_MS = 300;
const NETWORK_IDLE_MS = 5000;

export async function launchChromium(chromium, executablePath) {
  try {
    return await chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}) });
  } catch (error) {
    throw new Error(
      `Chromium for Playwright could not start (${error.message.split("\n")[0]}). ` +
        "Install it with: pnpm exec playwright install chromium (CI: pnpm exec playwright install --with-deps chromium). " +
        "Set PAGE_GATE_CHROMIUM to use another Chromium binary.",
    );
  }
}

/**
 * Visits `path` in `context` and returns judge(obs). `obs` holds what was
 * observed; judge returns { ok, reasons }. When the result is not ok and
 * `screenshotPath` is given, the page is captured before it closes. `act` does
 * something on the page once it has loaded (the smoke tests do). What it throws
 * is in obs.actError, and what goes wrong on the page meanwhile counts as well.
 */
export async function visit(context, { origin, path, judge, act, screenshotPath }) {
  const page = await context.newPage();
  const obs = {
    origin,
    navigations: [],
    console: [],
    pageErrors: [],
    failedRequests: [],
    badResponses: [],
    externalRequests: [],
    finalStatus: null,
    error: null,
    actError: null,
    dom: null,
  };
  const isSameOrigin = (url) => url.startsWith(`${origin}/`) || url === origin;

  page.on("console", (message) => {
    const location = message.location();
    obs.console.push({ type: message.type(), text: message.text(), url: location?.url ?? "" });
  });
  page.on("pageerror", (error) => obs.pageErrors.push(error.message));
  page.on("request", (request) => {
    const url = request.url();
    if (!isSameOrigin(url) && !/^(data|blob):/.test(url)) obs.externalRequests.push(url);
  });
  page.on("requestfailed", (request) => {
    const errorText = request.failure()?.errorText ?? "unknown error";
    // A navigation the page replaces (for example by a redirect) is not a failure.
    if (request.isNavigationRequest() && errorText === "net::ERR_ABORTED") return;
    obs.failedRequests.push(`${request.method()} ${request.url()} (${errorText})`);
  });
  page.on("response", (response) => {
    const request = response.request();
    if (request.isNavigationRequest() && request.frame() === page.mainFrame()) {
      obs.navigations.push({ status: response.status(), url: response.url(), location: response.headers().location ?? null, robots: response.headers()["x-robots-tag"] ?? null });
    } else if (response.status() >= 400) {
      obs.badResponses.push(`${response.status()} for ${request.method()} ${response.url()}`);
    }
  });

  let result;
  try {
    try {
      const response = await page.goto(`${origin}${path}`, { waitUntil: "load", timeout: 30000 });
      obs.finalStatus = response ? response.status() : null;
      await page.waitForLoadState("networkidle", { timeout: NETWORK_IDLE_MS }).catch(() => {});
      await page.waitForTimeout(SETTLE_MS);
      // Playwright says which thing it waited for on a line further down.
      if (act) await act(page).catch((error) => { obs.actError = [error.message.split("\n")[0], /waiting for .*/.exec(error.message)?.[0]].filter(Boolean).join(" "); });
      obs.dom = await page.evaluate(() => ({
        errorBoundary: document.querySelector("[data-error-boundary]") !== null,
        notFound: document.querySelector("[data-not-found]") !== null,
        dark: document.documentElement.classList.contains("dark"),
      }));
    } catch (error) {
      obs.error = error.message.split("\n")[0];
    }
    result = judge(obs);
    if (!result.ok && screenshotPath) {
      mkdirSync(screenshotPath.replace(/[^/]+$/, ""), { recursive: true });
      await page.screenshot({ path: screenshotPath, fullPage: true }).catch(() => {});
    }
  } finally {
    await page.close().catch(() => {});
  }
  return { ...result, obs };
}
