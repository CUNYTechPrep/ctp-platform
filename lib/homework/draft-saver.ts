// Saves a fellow's work a moment after they stop typing. One save at a time, in
// order, and what they type during a save goes into the next one. Framework-free;
// the page uses it through components/homework/use-draft.ts.

import type { RunnerLanguage } from "../runner/protocol";

export type DraftPatch = { language?: RunnerLanguage; code?: Partial<Record<RunnerLanguage, string>>; body?: string };
export type SaveState = "idle" | "saving" | "saved" | "retrying" | "stale" | "closed" | "signed-out" | "refused";
/** What the server said: a new date, or the status it refused with. Null when it couldn't be reached. */
export type SaveAnswer = { updatedAt: string } | { status: number } | null;
export type Send = (body: DraftPatch & { expectedUpdatedAt: string | null; saveId: string; lost?: string[] }) => Promise<SaveAnswer>;

export const SAVE_AFTER_MS = 1_000;
export const RETRY_AFTER_MS = 5_000;
export const MAX_LOST = 20;

const merge = (a: DraftPatch, b: DraftPatch): DraftPatch => ({ ...a, ...b, ...(a.code || b.code ? { code: { ...a.code, ...b.code } } : {}) });
const isEmpty = (patch: DraftPatch) => Object.keys(patch).length === 0;
const OVER: Record<number, SaveState> = { 401: "signed-out", 403: "closed", 404: "closed", 409: "stale" };

export function createDraftSaver({ updatedAt, send, onState, newId = () => crypto.randomUUID() }: { updatedAt: string | null; send: Send; onState: (state: SaveState) => void; newId?: () => string }) {
  let pending: DraftPatch = {};
  let latest = updatedAt;
  /** Saves that got no answer. The server may have them, and then the next one builds on ours and not on another tab's. */
  let lost: string[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  let going: Promise<void> | null = null;
  /** Set once saving can't work again without a reload. */
  let over = false;

  const later = (ms: number) => {
    clearTimeout(timer);
    timer = setTimeout(() => void save(), ms);
  };

  async function sendOnce() {
    const sending = pending;
    pending = {};
    onState("saving");
    const saveId = newId();
    const answer = await send({ ...sending, expectedUpdatedAt: latest, saveId, ...(lost.length > 0 ? { lost } : {}) });
    if (answer && "updatedAt" in answer) {
      latest = answer.updatedAt;
      lost = [];
      if (isEmpty(pending)) onState("saved");
      else later(SAVE_AFTER_MS);
      return;
    }
    // Keep what didn't get through. Anything typed since then wins.
    pending = merge(sending, pending);
    const end = answer && (OVER[answer.status] ?? (answer.status < 500 && answer.status !== 429 ? "refused" : undefined));
    if (end === "refused") {
      // Too long, for example. The next change tries again.
      onState("refused");
    } else if (end) {
      over = true;
      onState(end);
    } else {
      lost = [...lost, saveId].slice(-MAX_LOST);
      onState("retrying");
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
      if (!over) later(SAVE_AFTER_MS);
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
      clearTimeout(timer);
    },
  };
}

export type DraftSaver = ReturnType<typeof createDraftSaver>;
