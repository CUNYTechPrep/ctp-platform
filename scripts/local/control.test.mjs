import net from "node:net";
import { afterEach, expect, it, vi } from "vitest";

import { freePort } from "../page-gate/worker.mjs";
import { findRun, holdControl, stopRun } from "./control.mjs";

const open = [];
afterEach(() => {
  for (const close of open.splice(0)) close();
});
async function hold(root, options) {
  const run = await holdControl(root, options);
  if (run) open.push(run.close);
  return run;
}

it("lets one run hold the port, and says where it is and whether it's ready", async () => {
  const port = await freePort();
  expect(await findRun({ port })).toBeNull();
  const run = await hold("/work/one", { port, onStop: () => {} });
  expect(await hold("/work/two", { port, onStop: () => {} })).toBeNull();
  expect(await findRun({ port })).toEqual({ root: "/work/one", ready: false });
  run.ready();
  expect(await findRun({ port })).toEqual({ root: "/work/one", ready: true });
});

it("stops the run, and waits until it's over", async () => {
  const port = await freePort();
  let over = false;
  const sockets = new Set();
  const run = await hold("/work/one", {
    port,
    onStop: () =>
      setTimeout(() => {
        over = true;
        run.close();
        for (const socket of sockets) socket.destroy();
      }, 50),
  });
  run.server.on("connection", (socket) => sockets.add(socket));
  await stopRun({ port });
  expect(over).toBe(true);
  expect(await findRun({ port })).toBeNull();
});

it("isn't stopped by a web page", async () => {
  const port = await freePort();
  let stopped = false;
  await hold("/work/one", { port, onStop: () => (stopped = true) });
  await fetch(`http://127.0.0.1:${port}/`, { method: "POST", body: "stop\n" }).catch(() => {});
  expect(stopped).toBe(false);
});

it("says so when another program has the port", async () => {
  const server = net.createServer((socket) => socket.end("hello"));
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  open.push(() => server.close());
  await expect(findRun({ port: server.address().port })).rejects.toThrow(/Another program/);
});

it("gives up after two seconds on a port that never answers", async () => {
  // A connection that is never made.
  const connect = vi.spyOn(net, "connect").mockImplementation(() => new net.Socket());
  open.push(() => connect.mockRestore());
  const start = performance.now();
  expect(await findRun({ port: 1 })).toBeNull();
  expect(performance.now() - start).toBeGreaterThan(1_500);
  expect(performance.now() - start).toBeLessThan(4_000);
});

it("waits longer for a run that's there and busy", async () => {
  const server = net.createServer((socket) => setTimeout(() => socket.end(`${JSON.stringify({ root: "/work/one", ready: false })}\n`), 2_500));
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  open.push(() => server.close());
  expect(await findRun({ port: server.address().port })).toEqual({ root: "/work/one", ready: false });
});
