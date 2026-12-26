// Plays a demo by using the real parts the way a person would: it finds the box
// or the button by its name, then types or presses. So a demo breaks in its
// story when a label changes, and never shows something we don't have anymore.

export type Step = { /** What happens, for the list beside the demo. */ says: string } & ({ type: string; into: string } | { press: string });

const LETTER_MS = 22;
const LOOK_FOR_MS = 5_000;

export const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const nameOf = (element: Element) => (element.getAttribute("aria-label") ?? element.textContent ?? "").trim();

function findBox(root: HTMLElement, label: string): HTMLTextAreaElement | HTMLInputElement | null {
  const named = [...root.querySelectorAll("label")].find((element) => nameOf(element) === label)?.control;
  return named instanceof HTMLTextAreaElement || named instanceof HTMLInputElement ? named : null;
}

const findButton = (root: HTMLElement, name: string) => [...root.querySelectorAll("button")].find((element) => nameOf(element) === name && !element.disabled) ?? null;

/** Fills a box so that React hears about it. */
function fill(box: HTMLTextAreaElement | HTMLInputElement, text: string) {
  const kind = box instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement;
  Object.getOwnPropertyDescriptor(kind.prototype, "value")!.set!.call(box, text);
  box.dispatchEvent(new Event("input", { bubbles: true }));
}

async function lookFor<T>(find: () => T | null, going: () => boolean): Promise<T | null> {
  for (let waited = 0; waited < LOOK_FOR_MS && going(); waited += 50) {
    const found = find();
    if (found) return found;
    await pause(50);
  }
  return null;
}

/** Does one step. False when it was stopped, or when what it needs isn't there. */
export async function doStep(root: HTMLElement, step: Step, { letters, going }: { /** Type letter by letter. */ letters: boolean; going: () => boolean }): Promise<boolean> {
  if ("press" in step) {
    const button = await lookFor(() => findButton(root, step.press), going);
    if (!button || !going()) return false;
    button.click();
    return true;
  }
  const box = await lookFor(() => findBox(root, step.into), going);
  if (!box) return false;
  for (let end = letters ? 1 : step.type.length; end <= step.type.length; end += 1) {
    if (!going()) return false;
    fill(box, step.type.slice(0, end));
    if (letters) await pause(LETTER_MS);
  }
  return true;
}
