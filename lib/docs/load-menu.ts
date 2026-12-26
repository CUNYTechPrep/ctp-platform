import { cache } from "react";

import { getSession, withViewer } from "@/lib/auth/session";
import { audiencesOf, type Audience } from "@/lib/docs/audience";
import { menuFor, type MenuGroup } from "@/lib/docs/menu";
import { source } from "@/lib/docs/source";
import { loadHomeworkViewer } from "@/lib/homework/access";

/** The help menu for this person, or null when they're signed out. Looked up once for each request. */
export const loadMenu = cache(async (): Promise<MenuGroup[] | null> => {
  if (!(await getSession())) return null;
  const mine = await withViewer(async (session, db): Promise<ReadonlySet<Audience> | null> => (session ? audiencesOf(session.user.roles, await loadHomeworkViewer(db, session.user)) : null));
  if (!mine) return null;
  const pages = source.getPages().map(({ url, data }) => ({ url, title: data.title, description: data.description, for: data.for }));
  return menuFor(source.getPageTree().children, pages, mine);
});
