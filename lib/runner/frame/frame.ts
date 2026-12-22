// The script of the locked frame (app/runner/frame/route.ts serves the page and
// its rules). It starts the workers, passes their messages to the page, and is
// the one that stops a run: the clock lives here, outside the fellow's code.

import {
  LOAD_LIMIT_MS,
  RUN_LIMIT_MS,
  type FrameToPage,
  type FrameToWorker,
  type PageToFrame,
  type RunEnd,
  type RunnerLanguage,
  type RunRequest,
  type WorkerToFrame,
} from "../protocol";

const assets = document.documentElement.dataset;
const runnerBase = assets.runnerBase!;
const pyodideBase = assets.pyodideBase!;

const toPage = (message: FrameToPage) => window.parent.postMessage(message, document.documentElement.dataset.pageOrigin!);

// A worker made from a data: address keeps this frame's network rules and has no
// origin of its own. (A blob: address would do too, but Chrome can't start a
// module worker from one inside a sandboxed frame.) The text is fetched once and
// used for every restart.
const sources = new Map<RunnerLanguage, Promise<string>>();
function workerUrl(language: RunnerLanguage): Promise<string> {
  let url = sources.get(language);
  if (!url) {
    url = fetch(`${runnerBase}worker-${language}.js`).then(async (response) => {
      if (!response.ok) throw new Error(`The ${language} runner answered ${response.status}`);
      return `data:text/javascript;charset=utf-8,${encodeURIComponent(await response.text())}`;
    });
    url.catch(() => sources.delete(language));
    sources.set(language, url);
  }
  return url;
}

type Loaded = { worker: Worker; ready: Promise<void>; handlers: { message: (message: WorkerToFrame) => void; crash: (reason: string) => void } };

async function startWorker(language: RunnerLanguage): Promise<Loaded> {
  const worker = new Worker(await workerUrl(language), { type: "module", name: `runner-${language}` });
  const loaded: Loaded = { worker, ready: Promise.resolve(), handlers: { message: () => {}, crash: () => {} } };
  loaded.ready = new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Loading took too long")), LOAD_LIMIT_MS);
    const settle = (done: () => void) => {
      clearTimeout(timer);
      done();
    };
    worker.onmessage = ({ data }: MessageEvent<WorkerToFrame>) => {
      if (data.type === "loaded") settle(resolve);
      else if (data.type === "load-failed") settle(() => reject(new Error(data.reason)));
      else loaded.handlers.message(data);
    };
    worker.onerror = (event) => {
      event.preventDefault();
      const reason = event.message || "The runner stopped working";
      settle(() => reject(new Error(reason)));
      loaded.handlers.crash(reason);
    };
  });
  loaded.ready.catch(() => worker.terminate());
  const message: FrameToWorker = { type: "load", assetBase: pyodideBase };
  worker.postMessage(message);
  return loaded;
}

// TypeScript gets a new worker for each run. Python keeps one, because it takes
// seconds to start, and gets a new one only after a run had to be stopped.
let python: Promise<Loaded> | null = null;
function pythonWorker(): Promise<Loaded> {
  if (!python) {
    const started = startWorker("python");
    python = started;
    const forget = () => {
      if (python === started) python = null;
    };
    started.then((loaded) => loaded.ready).catch(forget);
  }
  return python;
}

let current: { id: number; stop: (end: RunEnd) => void } | null = null;

async function run(request: RunRequest) {
  current?.stop({ status: "stopped" });
  const { id, language } = request;
  let over = false;
  let loaded: Loaded | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const event = (message: WorkerToFrame & { type: "event" }) => toPage({ type: "event", id, event: message.event });

  const finish = (end: RunEnd, reusable: boolean) => {
    if (over) return;
    over = true;
    clearTimeout(timer);
    if (current?.id === id) current = null;
    if (loaded && !(reusable && language === "python")) {
      loaded.worker.terminate();
      if (language === "python") {
        python = null;
        // Start the next one now, so the wait is over before the next Run.
        void pythonWorker().catch(() => {});
      }
    }
    toPage({ type: "event", id, event: { type: "ended", end } });
  };
  current = { id, stop: (end) => finish(end, false) };

  const startClock = () => {
    clearTimeout(timer);
    timer = setTimeout(() => finish({ status: "timeout" }, false), RUN_LIMIT_MS);
  };

  toPage({ type: "event", id, event: { type: "loading" } });
  try {
    const starting = language === "python" ? await pythonWorker() : await startWorker(language);
    await starting.ready;
    if (over) {
      if (language !== "python") starting.worker.terminate();
      return;
    }
    loaded = starting;
  } catch (error) {
    finish({ status: "unavailable", reason: error instanceof Error ? error.message : String(error) }, false);
    return;
  }

  loaded.handlers.crash = (reason) => finish({ status: "unavailable", reason }, false);
  loaded.handlers.message = (message) => {
    if (message.type !== "event" || over) return;
    // Printing never restarts the clock. Only the start of the code and of each test does.
    if (message.event.type === "started" || message.event.type === "test-started") startClock();
    if (message.event.type === "ended") finish(message.event.end, !message.broken);
    else event(message);
  };
  const message: FrameToWorker = { type: "run", request };
  loaded.worker.postMessage(message);
}

window.addEventListener("message", ({ source, data }: MessageEvent<PageToFrame>) => {
  if (source !== window.parent) return;
  if (data.type === "run") void run(data.request);
  else if (data.type === "stop" && current?.id === data.id) current.stop({ status: "stopped" });
  else if (data.type === "warm" && data.language === "python") {
    const from = performance.now();
    pythonWorker()
      .then((loaded) => loaded.ready)
      .then(() => toPage({ type: "warmed", language: "python", ms: Math.round(performance.now() - from) }))
      .catch(() => {});
  }
});

toPage({ type: "ready" });
