// Only one `pnpm local` runs on a computer at a time. The one that runs holds
// this port, from before it touches the database until it's over. The computer
// frees the port however the run ends, so a crash leaves nothing locked.
//
// It answers with the folder it runs from, and `pnpm local --stop` ends it here.
// Only this computer can reach it.

import net from "node:net";

export const CONTROL_PORT = 15433;

/** Holds the port. Gives back null when another run has it. */
export function holdControl(root, { port = CONTROL_PORT, onStop }) {
  const state = { root, ready: false };
  return new Promise((resolve, reject) => {
    const server = net.createServer((socket) => {
      socket.on("error", () => {});
      let said = "";
      socket.setEncoding("utf8").on("data", (text) => {
        said = (said + text).slice(0, 100);
        // A web page can only send HTTP here, which never starts with one of these lines.
        if (said.startsWith("who\n")) socket.end(`${JSON.stringify(state)}\n`);
        else if (said.startsWith("stop\n")) onStop();
        else if (said.includes("\n")) socket.destroy();
      });
    });
    server.once("error", (error) => (error.code === "EADDRINUSE" ? resolve(null) : reject(error)));
    server.listen(port, "127.0.0.1", () => resolve({ server, ready: () => (state.ready = true), close: () => server.close() }));
  });
}

/** Sends one line, and gives back what came before the other side hung up. Null when nothing is there. */
function say(line, port, timeout) {
  return new Promise((resolve) => {
    let [answer, connected] = ["", false];
    const socket = net.connect(port, "127.0.0.1", () => {
      connected = true;
      // A run that's busy can take a while to answer.
      socket.setTimeout(timeout);
      socket.write(`${line}\n`);
    });
    socket.setEncoding("utf8").on("data", (text) => (answer += text));
    // On WSL with mirrored networking, a port nobody uses never answers instead of refusing.
    socket.setTimeout(Math.min(timeout, 2_000), () => socket.destroy());
    // Stopping ends the other process, which can look like an error here.
    socket.on("error", () => {});
    socket.on("close", () => resolve(connected ? answer : null));
  });
}

/** The run that holds the port: its folder, and whether it's ready. Null when there's none. */
export async function findRun({ port = CONTROL_PORT } = {}) {
  // Setting up a new database keeps a run busy for a while.
  const answer = await say("who", port, 30_000);
  if (answer === null) return null;
  try {
    const { root, ready } = JSON.parse(answer);
    if (typeof root === "string") return { root, ready: ready === true };
  } catch {
    // Something else uses the port.
  }
  throw new Error(`Another program uses port ${port}, which pnpm local needs. Close it and try again.`);
}

/** Stops that run, and waits until it's over. */
export async function stopRun({ port = CONTROL_PORT } = {}) {
  await say("stop", port, 30_000);
  if ((await findRun({ port })) !== null) throw new Error("The platform didn't stop. Try again, or close the terminal it runs in.");
}
