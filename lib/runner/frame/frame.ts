// The script of the locked frame (app/runner/frame/route.ts serves the page and
// its rules). It starts the workers, passes their messages to the page, and is
// the one that stops a run: the clock lives here, outside the fellow's code.

import {
  LOAD_LIMIT_MS,
  RUN_LIMIT_MS,
  START_LIMIT_MS,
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

// Browsers disagree on how a module worker can start inside a sandboxed frame.
// Chrome 159 refuses a blob: address and takes a data: one. Safari 27 takes both,
// but a worker from a data: address then can't import the fellow's code. So try
// a tiny blob: worker once, and use data: where that fails. Either way the worker
// keeps this frame's network rules and has none of the platform's origin.
type AddressKind = "blob" | "data";
let addressKind: Promise<AddressKind> | null = null;
function findAddressKind(): Promise<AddressKind> {
  addressKind ??= new Promise((resolve) => {
    const url = toAddress("postMessage(1)", "blob");
    const probe = new Worker(url, { type: "module" });
    const answer = (kind: AddressKind) => {
      probe.terminate();
      URL.revokeObjectURL(url);
      resolve(kind);
    };
    probe.onmessage = () => answer("blob");
    probe.onerror = (event) => {
      event.preventDefault();
      answer("data");
    };
  });
  return addressKind;
}

function toAddress(code: string, kind: AddressKind): string {
  return kind === "blob" ? URL.createObjectURL(new Blob([code], { type: "text/javascript" })) : `data:text/javascript;charset=utf-8,${encodeURIComponent(code)}`;
}

// Each worker's text is fetched once and used for every restart.
const addresses = new Map<RunnerLanguage, Promise<string>>();
function workerAddress(language: RunnerLanguage): Promise<string> {
  let address = addresses.get(language);
  if (!address) {
    address = Promise.all([fetch(`${runnerBase}worker-${language}.js`), findAddressKind()]).then(async ([response, kind]) => {
      if (!response.ok) throw new Error(`The ${language} runner answered ${response.status}`);
      return toAddress(await response.text(), kind);
    });
    address.catch(() => addresses.delete(language));
    addresses.set(language, address);
  }
  return address;
}

type Loaded = { worker: Worker; ready: Promise<void>; handlers: { message: (message: WorkerToFrame) => void; crash: (reason: string) => void } };

async function startWorker(language: RunnerLanguage): Promise<Loaded> {
  const worker = new Worker(await workerAddress(language), { type: "module", name: `runner-${language}` });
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

  /** Null when it can't load, or when the run was over first. */
  const load = async (): Promise<Loaded | null> => {
    try {
      const starting = language === "python" ? await pythonWorker() : await startWorker(language);
      await starting.ready;
      if (!over) return starting;
      if (language !== "python") starting.worker.terminate();
    } catch (error) {
      finish({ status: "unavailable", reason: error instanceof Error ? error.message : String(error) }, false);
    }
    return null;
  };

  const giveTo = (worker: Loaded) => {
    loaded = worker;
    let started = false;
    worker.handlers.crash = (reason) => finish({ status: "unavailable", reason }, false);
    worker.handlers.message = (message) => {
      if (message.type !== "event" || over || loaded !== worker) return;
      if (message.event.type === "started") started = true;
      // What comes before that is still from the last run, which can go on printing.
      else if (language === "python" && !started && message.event.type !== "ended") return;
      // Printing never restarts the clock. Only the start of the code and of each test does.
      if (message.event.type === "started" || message.event.type === "test-started") startClock();
      if (message.event.type === "ended") finish(message.event.end, !message.broken);
      else event(message);
    };
    const message: FrameToWorker = { type: "run", request };
    worker.worker.postMessage(message);
  };

  toPage({ type: "event", id, event: { type: "loading" } });
  const first = await load();
  if (!first) return;
  if (language === "python") {
    // Code can leave something for later, like an async task, and that can loop
    // forever after its run is over, with no clock on it. Then this run never
    // starts. Nothing of it has happened yet, so a new Python gets it.
    timer = setTimeout(async () => {
      first.worker.terminate();
      loaded = null;
      python = null;
      const second = await load();
      if (!second) return;
      startClock();
      giveTo(second);
    }, START_LIMIT_MS);
  }
  giveTo(first);
}

window.addEventListener("message", ({ source, data }: MessageEvent<PageToFrame>) => {
  if (source !== window.parent) return;
  if (data.type === "ping") toPage({ type: "pong" });
  else if (data.type === "run") void run(data.request);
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
