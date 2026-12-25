// When this page's work was last saved, for as long as the tab is open. The
// browser's Back button can bring a page back the way it was first loaded, and
// this is how that page knows that its work is old.

type Saved = { at: string | null; saving: Promise<unknown> };
const lastSaved = new Map<string, Saved>();
const nameOf = (userId: string, itemId: string) => `${userId} ${itemId}`;

/** For when they leave the page. The last save may still be on its way, so its date comes after it. */
export function leftWork(userId: string, itemId: string, at: () => string | null, saving: Promise<unknown>) {
  const saved: Saved = { at: at(), saving: saving.catch(() => {}).then(() => (saved.at = at())) };
  lastSaved.set(nameOf(userId, itemId), saved);
}

/** Resolves once the last save is over. */
export const lastSaveOver = (userId: string, itemId: string): Promise<unknown> => lastSaved.get(nameOf(userId, itemId))?.saving ?? Promise.resolve();

/** Whether work with this date is older than what was saved here. */
export function isOld(userId: string, itemId: string, updatedAt: string | null): boolean {
  const at = lastSaved.get(nameOf(userId, itemId))?.at;
  return Boolean(at && (updatedAt === null || updatedAt < at));
}

/** Whether they have worked on this since the tab was opened. */
export const cameBack = (userId: string, itemId: string) => lastSaved.has(nameOf(userId, itemId));
