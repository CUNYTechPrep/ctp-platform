// The page's side of the runner: owns the locked frame, sends it code and hands
// back what happened. Framework-free; components use it through useRunner.

import {
  LOAD_LIMIT_MS,
  RUN_LIMIT_MS,
  type FrameToPage,
  type PageToFrame,
  type RunEnd,
  type RunEvent,
  type RunnerLanguage,
  type RunnerTests,
} from "./protocol";

export const RUNNER_FRAME_PATH = "/runner/frame";

export type RunInput = { language: RunnerLanguage; code: string; tests?: RunnerTests };
export type RunHandle = { ended: Promise<RunEnd>; stop(): void };

export type Runner = {
  /** Starts loading a language before it is needed. Python takes a few seconds the first time. */
  warm(language: RunnerLanguage): void;
  /** Runs the code. A run that is still going is stopped first. */
  run(input: RunInput, onEvent: (event: RunEvent) => void): RunHandle;
  dispose(): void;
};

/** The frame stops a run by itself. If the frame has gone quiet too, the page replaces it. */
const FRAME_GRACE_MS = 3_000;
/**
 * How long a loaded frame has to answer while a run waits to start. Code that
 * fills the memory can take the whole frame down with it, sometimes only after
 * the next run was let in, and a dead frame looks like one that is loading.
 */
const FRAME_ANSWER_MS = 3_000;
/**
 * How long a new frame has to open. When code filled the memory, the browser can
 * still be ending the old frame, and take the new one down with it. Each next try
 * gets twice as long, so a slow connection gets there too.
 */
const FRAME_OPEN_MS = 10_000;

/** One frame for the runs, also when it had to be put on the page again. */
type Frame = { element: HTMLIFrameElement; opening: ReturnType<typeof setTimeout>; heard: number };

export function createRunner({
  framePath = RUNNER_FRAME_PATH,
  onWarmed,
}: { framePath?: string; onWarmed?: (language: RunnerLanguage, ms: number) => void } = {}): Runner {
  let frame: Frame | null = null;
  let ready = false;
  let queue: PageToFrame[] = [];
  let nextId = 1;
  const runs = new Map<number, { onEvent: (event: RunEvent) => void; end: (end: RunEnd) => void }>();

  function putOnPage(): HTMLIFrameElement {
    const element = document.createElement("iframe");
    // allow-scripts without allow-same-origin: the frame gets an origin of its
    // own, so it has none of the platform's cookies, storage or pages.
    element.setAttribute("sandbox", "allow-scripts");
    element.src = framePath;
    element.title = "Code runner";
    element.tabIndex = -1;
    element.setAttribute("aria-hidden", "true");
    element.style.cssText = "position:absolute;width:0;height:0;border:0;visibility:hidden";
    document.body.appendChild(element);
    return element;
  }

  function openFrame() {
    ready = false;
    const opened: Frame = { element: putOnPage(), opening: setTimeout(() => tryAgain(FRAME_OPEN_MS), FRAME_OPEN_MS), heard: 0 };
    // What's waiting in the queue goes to whichever try opens first.
    const tryAgain = (waited: number) => {
      opened.element.remove();
      opened.element = putOnPage();
      opened.opening = setTimeout(() => tryAgain(waited * 2), waited * 2);
    };
    frame = opened;
  }

  function post(message: PageToFrame) {
    if (!frame) openFrame();
    // "*" because a sandboxed frame has no origin that can be named. It only
    // ever gets the fellow's own code and the tests they can already see.
    if (ready) frame!.element.contentWindow?.postMessage(message, "*");
    else queue.push(message);
  }

  /** Only for the frame a run was sent to. A later run may already have a new one. */
  function replaceFrame(broken: Frame | null) {
    if (!frame || frame !== broken) return;
    clearTimeout(frame.opening);
    frame.element.remove();
    frame = null;
    ready = false;
    queue = [];
  }

  function onMessage({ source, data }: MessageEvent<FrameToPage>) {
    if (!frame || source !== frame.element.contentWindow || typeof data !== "object" || data === null) return;
    frame.heard += 1;
    if (data.type === "ready") {
      clearTimeout(frame.opening);
      ready = true;
      const waiting = queue;
      queue = [];
      for (const message of waiting) post(message);
    } else if (data.type === "warmed") {
      onWarmed?.(data.language, data.ms);
    } else if (data.type === "event") {
      const run = runs.get(data.id);
      if (!run) return;
      run.onEvent(data.event);
      if (data.event.type === "ended") run.end(data.event.end);
    }
  }
  window.addEventListener("message", onMessage);

  return {
    warm: (language) => post({ type: "warm", language }),
    run(input, onEvent) {
      const id = nextId;
      nextId += 1;
      const message: PageToFrame = { type: "run", request: { id, ...input } };
      let watchdog: ReturnType<typeof setTimeout>;
      let answered = false;
      let stopping = false;
      let owner = frame;
      const endHere = (end: RunEnd) => {
        const run = runs.get(id);
        run?.onEvent({ type: "ended", end });
        run?.end(end);
      };
      // Until the code starts, the frame is asked every few seconds if it is still
      // there. If not, a new one gets the same run: nothing of it has happened yet.
      let heard = 0;
      const checkFrame = () => {
        const isLast = id === nextId - 1;
        if (frame === owner) {
          if (!ready) return;
          if (frame!.heard !== heard) {
            heard = frame!.heard;
            post({ type: "ping" });
            return;
          }
          replaceFrame(owner);
        }
        if (stopping || !isLast) return endHere({ status: "stopped" });
        post(message);
        owner = frame;
        heard = 0;
      };
      const checking = setInterval(checkFrame, FRAME_ANSWER_MS);
      const ended = new Promise<RunEnd>((resolve) => {
        const watch = (ms: number, end: RunEnd) => {
          clearTimeout(watchdog);
          watchdog = setTimeout(() => {
            replaceFrame(owner);
            onEvent({ type: "ended", end });
            finish(end);
          }, ms);
        };
        const finish = (end: RunEnd) => {
          clearTimeout(watchdog);
          clearInterval(checking);
          runs.delete(id);
          resolve(end);
        };
        runs.set(id, {
          end: finish,
          onEvent: (event) => {
            answered = true;
            if (event.type !== "loading") clearInterval(checking);
            if (event.type === "started" || event.type === "test-started") watch(RUN_LIMIT_MS + FRAME_GRACE_MS, { status: "timeout" });
            onEvent(event);
          },
        });
        watch(LOAD_LIMIT_MS + FRAME_GRACE_MS, { status: "unavailable", reason: "The runner did not load" });
      });
      heard = ready ? frame!.heard : 0;
      post(message);
      owner = frame;
      const stop = () => {
        stopping = true;
        // One that is still waiting for the frame to open never has to start.
        if (ready) post({ type: "stop", id });
        else queue = queue.filter((waiting) => waiting !== message);
        // The frame may not be there to answer, so the page ends the run itself.
        if (!answered) endHere({ status: "stopped" });
      };
      return { ended, stop };
    },
    dispose() {
      window.removeEventListener("message", onMessage);
      replaceFrame(frame);
      // Clears their timers too, so nothing is reported after this.
      for (const run of Array.from(runs.values())) run.end({ status: "stopped" });
    },
  };
}
