// A few WebDriver calls over HTTP, enough to open a page and read from it.
// Safari can only be driven this way, and Chrome and Firefox speak the same
// protocol, so one script covers all three without another package.

import { spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";

const DRIVERS = {
  chrome: { command: "chromedriver", dir: process.env.CHROMEWEBDRIVER, args: (port) => [`--port=${port}`], options: { "goog:chromeOptions": { args: ["--headless=new"] } } },
  firefox: { command: "geckodriver", dir: process.env.GECKOWEBDRIVER, args: (port) => ["--port", String(port)], options: { "moz:firefoxOptions": { args: ["-headless"] } } },
  safari: { command: "safaridriver", dir: "/usr/bin", args: (port) => ["-p", String(port)], options: {} },
};

export const BROWSERS = Object.keys(DRIVERS);

/** Starts the browser. A driver can drop its first request while the last browser is still closing, so it gets three tries. */
export async function openBrowser(browser, port) {
  for (let tries = 1; ; tries += 1) {
    try {
      return await openOnce(browser, port);
    } catch (error) {
      if (tries === 3) throw error;
      console.log(`${browser} didn't start: ${error.message}. Trying again.`);
      await sleep(2_000);
    }
  }
}

async function openOnce(browser, port) {
  const { command, dir, args, options } = DRIVERS[browser];
  const driver = spawn(dir ? `${dir}/${command}` : command, args(port), { stdio: "inherit" });
  const base = `http://127.0.0.1:${port}`;

  async function call(method, path, body) {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    }).catch((error) => {
      throw new Error(`${browser}: ${method} ${path}: the driver dropped the connection (${error.cause?.code ?? error.message})`);
    });
    const { value } = await response.json();
    if (!response.ok) throw new Error(`${browser}: ${method} ${path}: ${value?.error}: ${value?.message}`);
    return value;
  }

  async function start() {
    for (let tries = 0; ; tries += 1) {
      try {
        await call("GET", "/status");
        break;
      } catch (error) {
        if (tries > 50) throw error;
        await sleep(200);
      }
    }
    return call("POST", "/session", { capabilities: { alwaysMatch: { browserName: browser, ...options } } });
  }

  const { sessionId, capabilities } = await start().catch((error) => {
    // Nobody gets a browser to close, so the driver has to stop here.
    driver.kill();
    throw error;
  });
  const session = `/session/${sessionId}`;
  const ELEMENT = "element-6066-11e4-a52e-4f735466cecf";
  const find = async (selector) => (await call("POST", `${session}/element`, { using: "css selector", value: selector }))[ELEMENT];

  return {
    name: `${capabilities.browserName} ${capabilities.browserVersion} on ${capabilities.platformName}`,
    open: (url) => call("POST", `${session}/url`, { url }),
    evaluate: (script, ...args) => call("POST", `${session}/execute/sync`, { script, args }),
    click: async (selector) => call("POST", `${session}/element/${await find(selector)}/click`, {}),
    type: async (selector, text) => call("POST", `${session}/element/${await find(selector)}/value`, { text }),
    screenshot: async () => Buffer.from(await call("GET", `${session}/screenshot`), "base64"),
    async close() {
      await call("DELETE", session).catch(() => {});
      driver.kill();
    },
  };
}
