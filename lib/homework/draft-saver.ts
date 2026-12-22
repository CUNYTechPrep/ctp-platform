// Saves a fellow's work a moment after they stop typing. One save at a time, in
// order, and what they type during a save goes into the next one. Framework-free;
// the page uses it through components/homework/use-draft.ts.

import type { RunnerLanguage } from "../runner/protocol";

export type DraftPatch = { language?: RunnerLanguage; code?: Partial<Record<RunnerLanguage, string>>; body?: string };
export type SaveState = "idle" | "saving" | "saved" | "retrying" | "stale" | "closed" | "signed-out" | "refused";
/** What the server said: a new date, or the status it refused with. Null when it couldn't be reached. */
export type SaveAnswer = { updatedAt: string } | { status: number } | null;
export type Send = (body: DraftPatch & { expectedUpdatedAt: string | null; saveId: string }) => Promise<SaveAnswer>;

export const SAVE_AFTER_MS = 1_000;
export const RETRY_AFTER_MS = 5_000;

const merge = (a: DraftPatch, b: DraftPatch): DraftPatch => ({ ...a, ...b, ...(a.code || b.code ? { code: { ...a.code, ...b.code } } : {}) });
const isEmpty = (patch: DraftPatch) => Object.keys(patch).length === 0;
const OVER: Record<number, SaveState> = { 401: "signed-out", 403: "closed", 404: "closed", 409: "stale" };

export function createDraftSaver({ updatedAt, send, onState, newId = () => crypto.randomUUID() }: { updatedAt: string | null; send: Send; onState: (state: SaveState) => void; newId?: () => string }) {
  let pending: DraftPatch = {};
  let latest = updatedAt;
  /**
   * Every try since the last answer shares a name and has its own number. A try
   * without an answer may still have been saved, and from the name the server
   * knows that the next one builds on ours and not on another tab's.
   */
  let name = newId();
  let tries = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let going: Promise<void> | null = null;
  let state: SaveState = "idle";
  /** Set once saving can't work again without a reload. */
  let over = false;
  /** Set once the page is done with this. What is waiting gets its last try, and no more after it. */
  let disposed = false;

  const show = (next: SaveState) => {
    state = next;
    onState(next);
  };

  const later = (ms: number) => {
    clearTimeout(timer);
    if (!disposed) timer = setTimeout(() => void save(), ms);
  };

  async function sendOnce() {
    const sending = pending;
    pending = {};
    show("saving");
    tries += 1;
    const answer = await send({ ...sending, expectedUpdatedAt: latest, saveId: `${name}.${tries}` });
    if (answer && "updatedAt" in answer) {
      latest = answer.updatedAt;
      name = newId();
      tries = 0;
      if (isEmpty(pending)) show("saved");
      else later(SAVE_AFTER_MS);
      return;
    }
    // Keep what didn't get through. Anything typed since then wins.
    pending = merge(sending, pending);
    const end = answer && (OVER[answer.status] ?? (answer.status < 500 && answer.status !== 429 ? "refused" : undefined));
    if (end === "refused") {
      // Too long, for example. The next change tries again.
      show("refused");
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
    get updatedAt() {
      return latest;
    },
    /** After something else changed the row, such as turning it in. */
    setUpdatedAt(next: string) {
      latest = next;
    },
    dispose() {
      disposed = true;
      clearTimeout(timer);
    },
  };
}

export type DraftSaver = ReturnType<typeof createDraftSaver>;
