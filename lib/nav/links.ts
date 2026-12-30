// What the menu is made of, and which entry a page belongs to. Nothing from the server, so the menu in the browser uses it too.

export type NavLink = { url: string; title: string; /** The start of the address of the pages that belong to it. */ also?: readonly string[] };
/** `more` is what people need less often. `teams` has the pages about teams for whoever looks after them, which share one entry. */
export type SiteMenu = { main: NavLink[]; more: NavLink[]; teams: NavLink[] };
export const NO_MENU: SiteMenu = { main: [], more: [], teams: [] };

/** Whether someone has a dashboard. For a mentor or an alum it would only have their account, so they start on the directory. */
export const hasDashboard = ({ main }: SiteMenu) => main[0]?.url === "/me";
/** The entry that a page belongs to: the one with the longest address that it starts with. The dashboard is only itself. */
export function currentUrl(pathname: string | null, links: readonly NavLink[]): string | null {
  if (!pathname) return null;
  const fits = (start: string) => pathname === start || (start !== "/me" && pathname.startsWith(`${start}/`));
  let best: { url: string; length: number } | null = null;
  for (const { url, also = [] } of links) for (const start of [url, ...also]) if (fits(start) && start.length > (best?.length ?? 0)) best = { url, length: start.length };
  return best?.url ?? null;
}
