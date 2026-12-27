// The names and links for the chats a fellow's browser keeps (agent-logs.ts). Nothing
// about the chats themselves is here, because the server doesn't have them.

import type { Db } from "../auth/store";
import type { AgentLogsFor } from "./agent-logs";
import { allowedKinds } from "./design-answers";
import type { HomeworkFeed } from "./feed";

/** The entry to write now: the next one due that isn't turned in, or else the newest one they can open. */
export function currentEntry({ todo, items }: Pick<HomeworkFeed, "todo" | "items">, now: Date): AgentLogsFor["entry"] {
  const entries = [...todo, ...items].filter(({ kind, href }) => kind === "ENTRY" && href !== null);
  const next = todo.find(({ kind, href, at }) => kind === "ENTRY" && href !== null && (at === null || at > now));
  const pick = next ?? entries.sort((a, b) => b.week - a.week)[0];
  return pick ? { title: pick.title, href: pick.href! } : null;
}

/** What the list needs to know. Null for everyone but the fellow themselves. It only has homework from their own feed. */
export async function loadAgentLogs(db: Db, feed: HomeworkFeed | null, userId: string, now: Date): Promise<AgentLogsFor | null> {
  if (!feed?.own || feed.dropped) return null;
  const items = [...feed.todo, ...feed.items].filter(({ kind }) => kind !== "ENTRY" && kind !== "TICK");
  const rows = await db.homeworkItem.findMany({
    where: { id: { in: items.map(({ itemId }) => itemId) } },
    select: { id: true, versions: { where: { publishedAt: { not: null } }, orderBy: { number: "desc" }, take: 1, select: { diagrams: true } } },
  });
  const systems = new Set(rows.filter(({ versions: [version] }) => version && allowedKinds(version.diagrams).length > 1).map(({ id }) => id));
  return { userId, homework: items.map(({ itemId, week, title, href }) => ({ itemId, week, title, href, system: systems.has(itemId) })), entry: currentEntry(feed, now) };
}
