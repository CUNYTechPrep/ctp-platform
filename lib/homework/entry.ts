// The weekly self-advocacy entry: a few lines and one link. No server code, so
// the page can use it.

export const MAX_ENTRY_CHARS = 1_000;
export const MAX_LINK_CHARS = 500;

/** One that is turned in. */
export type Entry = { submissionId: string; week: number; body: string; link: string };

/** The link as an address that is safe to put on a page, or null. */
export function safeLink(text: string): string | null {
  try {
    const url = new URL(text.trim());
    return url.protocol === "https:" && url.hostname.includes(".") && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

/** What is missing before an entry can be turned in, or null. */
export function unfinishedEntry({ body, link }: { body: string; link: string }): string | null {
  if (body.trim() === "") return "Write your two or three lines first.";
  return safeLink(link) ? null : "Add a link that shows it. It starts with https://.";
}
