// Keeps a run's output inside its limits. Each write goes out straight away, so
// what was printed before an endless loop is already on the page when the loop
// is stopped. Past a limit nothing more is sent, so a loop that prints forever
// can't fill the page's message queue.

import { MAX_OUTPUT_CHARS, MAX_OUTPUT_LINES, MAX_OUTPUT_WRITES, type OutputStream, type RunEvent } from "./protocol";

export type OutputWriter = { write(stream: OutputStream, text: string): void; readonly limited: boolean };

export function createOutput(
  send: (event: RunEvent) => void,
  limits = { lines: MAX_OUTPUT_LINES, chars: MAX_OUTPUT_CHARS, writes: MAX_OUTPUT_WRITES },
): OutputWriter {
  let lines = 0;
  let chars = 0;
  let writes = 0;
  let limited = false;

  function stop() {
    limited = true;
    send({ type: "output-limit" });
  }

  return {
    get limited() {
      return limited;
    },
    write(stream, text) {
      if (limited || text === "") return;
      let kept = text;
      let over = false;

      if (kept.length > limits.chars - chars) {
        kept = kept.slice(0, limits.chars - chars);
        over = true;
      }
      // Cut after the line break that reaches the line limit.
      let from = 0;
      for (;;) {
        const at = kept.indexOf("\n", from);
        if (at === -1) break;
        lines += 1;
        from = at + 1;
        if (lines >= limits.lines) {
          kept = kept.slice(0, from);
          over = true;
          break;
        }
      }
      chars += kept.length;
      writes += 1;
      if (writes >= limits.writes) over = true;

      if (kept !== "") send({ type: "output", stream, text: kept });
      if (over) stop();
    },
  };
}
