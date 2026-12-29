// Saves a fellow's work a moment after they stop typing. One save at a time, in
// order, and what they type during a save goes into the next one. Framework-free;
// the page uses it through components/homework/use-draft.ts.

import type { DesignAnswer } from "./design-answers";
import type { Claims } from "./entry";
import type { Replies } from "./questions";
import type { Unsaved } from "./kept-work";
import type { RunnerLanguage } from "../runner/protocol";

export type DraftPatch = { language?: RunnerLanguage; code?: Partial<Record<RunnerLanguage, string>>; body?: string; claims?: Claims; answers?: DesignAnswer[]; /** Only the questions that changed. */ replies?: Replies };
export type SaveState = "idle" | "saving" | "saved" | "retrying" | "stale" | "closed" | "gone" | "signed-out" | "refused";
/** What the server said: a new date, or the status it refused with and why. Null when it couldn't be reached. */
export type SaveAnswer = { updatedAt: string } | { status: number; message?: string } | null;
/** What a change to the row builds on, and the name it goes by. */
export type Row = { expectedUpdatedAt: string | null; saveId: string };
export type Send = (body: DraftPatch & Row) => Promise<SaveAnswer>;

export const SAVE_AFTER_MS = 1_000;
export const RETRY_AFTER_MS = 5_000;

const merge = (a: DraftPatch, b: DraftPatch): DraftPatch => ({ ...a, ...b, ...(a.code || b.code ? { code: { ...a.code, ...b.code } } : {}), ...(a.replies || b.replies ? { replies: { ...a.replies, ...b.replies } } : {}) });
const isEmpty = (patch: DraftPatch) => Object.keys(patch).length === 0;
const OVER: Record<number, SaveState> = { 401: "signed-out", 403: "closed", 404: "gone", 409: "stale" };

/**
 * A random name. Not crypto.randomUUID(): browsers only have that on https and
 * localhost, so without it a problem couldn't open at http://192.168.x.x, where
 * you try the platform on your phone.
 */
export const newSaveName = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, "0")).join("");

export function createDraftSaver({ updatedAt, send, onState, newId = newSaveName, restored, keep, has = () => true }: { updatedAt: string | null; send: Send; onState: (state: SaveState) => void; newId?: () => string; /** What an earlier page couldn't save. It goes on from there. */ restored?: Unsaved; /** Keeps what isn't saved in the browser, and says whether that worked. Null means it can go. */ keep?: (work: Unsaved | null) => boolean; /** Whether what it kept is still there. */ has?: () => boolean }) {
  let pending: DraftPatch = restored?.patch ?? {};
  /** On its way, and not saved until there's an answer. */
  let onItsWay: DraftPatch = {};
  let kept = false;
  let latest = restored ? restored.expectedUpdatedAt : updatedAt;
  /**
   * Every try since the last answer shares a name and has its own number. A try
   * without an answer may still have been saved, and from the name the server
   * knows that the next one builds on ours and not on another tab's.
   */
  let name = restored?.name ?? newId();
  let tries = restored?.tries ?? 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let going: Promise<void> | null = null;
  let state: SaveState = "idle";
  let why: string | undefined;
  /** From a try that didn't work until one that does. The next try can take a while, and it isn't saved during that either. */
  let failing = false;
  /** Set once saving can't work again without a reload. */
  let over = false;
  /** Set once the page is done with this. What is waiting gets its last try, and no more after it. */
  let disposed = false;

  const show = (next: SaveState, said?: string) => {
    state = next;
    why = said;
    onState(next);
  };

  const remember = () => {
    const patch = merge(onItsWay, pending);
    kept = keep?.(isEmpty(patch) ? null : { patch, expectedUpdatedAt: latest, name, tries, sent: isEmpty(pending) }) ?? false;
  };

  const later = (ms: number) => {
    clearTimeout(timer);
    if (!disposed) timer = setTimeout(() => void save(), ms);
  };

  /** The server has everything up to here, so the next try starts over under a new name. */
  const settle = (at: string) => {
    latest = at;
    name = newId();
    tries = 0;
    failing = false;
  };

  async function sendOnce() {
    const sending = pending;
    onItsWay = sending;
    pending = {};
    tries += 1;
    remember();
    show("saving");
    const answer = await send({ ...sending, expectedUpdatedAt: latest, saveId: `${name}.${tries}` });
    if (answer && "updatedAt" in answer) {
      settle(answer.updatedAt);
      onItsWay = {};
      remember();
      if (isEmpty(pending)) show("saved");
      else later(SAVE_AFTER_MS);
      return;
    }
    // Keep what didn't get through. Anything typed since then wins.
    pending = merge(sending, pending);
    onItsWay = {};
    remember();
    failing = true;
    const end = answer && (OVER[answer.status] ?? (answer.status < 500 && answer.status !== 429 ? "refused" : undefined));
    if (end === "refused") {
      // Too long, for example. The server says which, and the next change tries again.
      show("refused", answer?.message);
    } else if (end) {
      over = true;
      show(end);
    } else {
      show("retrying");
      later(RETRY_AFTER_MS);
    }
  }

  async function save(): Promise<void> {
    clearTimeout(timer);
    if (going) return going;
    if (over || isEmpty(pending)) return;
    going = sendOnce().finally(() => {
      going = null;
    });
    return going;
  }

  return {
    change(patch: DraftPatch) {
      pending = merge(pending, patch);
      remember();
      if (over) return;
      // What they just typed isn't saved yet, so don't say that it is.
      if (state === "saved") show("idle");
      later(SAVE_AFTER_MS);
    },
    /** Saves what is waiting now. True when everything is saved. */
    async flush(): Promise<boolean> {
      await save();
      // A change can arrive while the first save is on its way.
      if (!isEmpty(pending) && !over) await save();
      return isEmpty(pending) && !over;
    },
    get unsaved() {
      return !isEmpty(pending) || going !== null;
    },
    /** Something isn't saved, and one more try as they leave most likely won't help. */
    get stuck() {
      return failing && (!isEmpty(pending) || going !== null);
    },
    /** What isn't saved is in this browser, so closing the page doesn't lose it. */
    get kept() {
      return kept && has();
    },
    get updatedAt() {
      return latest;
    },
    /** The server's reason, when it refused what they wrote. */
    get why() {
      return why;
    },
    /**
     * For another request that changes the same row, such as turning it in. Saves
     * wait until it's over. It goes under this page's name too, so when its answer
     * gets lost, the next save still knows the row as ours. Flush first.
     */
    async inTurn<T>(request: (row: Row) => Promise<T>, dateIn: (answer: T) => string | undefined): Promise<T> {
      let done = () => {};
      going = new Promise<void>((resolve) => (done = resolve));
      try {
        tries += 1;
        const answer = await request({ expectedUpdatedAt: latest, saveId: `${name}.${tries}` });
        const at = dateIn(answer);
        if (at) settle(at);
        return answer;
      } finally {
        going = null;
        done();
        if (!isEmpty(pending) && !over) later(SAVE_AFTER_MS);
      }
    },
    dispose() {
      disposed = true;
      clearTimeout(timer);
    },
  };
}

export type DraftSaver = ReturnType<typeof createDraftSaver>;
