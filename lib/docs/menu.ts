// The help menu for one reader: only the pages for them, and no empty headings.

import type { Audience } from "./audience";

export type MenuPage = { url: string; title: string; description: string };
export type MenuGroup = { name: string | null; pages: MenuPage[] };

/** What the menu needs from the page tree. `type` tells a page from a heading between pages. */
export type MenuNode = { type: string; name?: unknown; url?: string };
export type DocsPageInfo = MenuPage & { for: Audience | readonly Audience[] };

export function menuFor(nodes: readonly MenuNode[], pages: readonly DocsPageInfo[], mine: ReadonlySet<Audience>): MenuGroup[] {
  const theirs = new Map(pages.filter((page) => [page.for].flat().some((one) => mine.has(one))).map((page) => [page.url, page]));
  const groups: MenuGroup[] = [{ name: null, pages: [] }];
  for (const node of nodes) {
    if (node.type === "separator") groups.push({ name: String(node.name ?? ""), pages: [] });
    const page = node.type === "page" ? theirs.get(node.url ?? "") : undefined;
    if (page) groups.at(-1)!.pages.push({ url: page.url, title: page.title, description: page.description });
  }
  return menuOf(groups);
}

/** Without the headings that have nothing under them. */
export const menuOf = (groups: MenuGroup[]): MenuGroup[] => groups.filter((group) => group.pages.length > 0);

const has = (menu: readonly MenuGroup[], url: string) => menu.some(({ pages }) => pages.some((page) => page.url === url));

/** Whether a link to a page opens for this reader. A page for `program` opens only for them, and any other one for everyone signed in. */
export const mayOpen = ({ url, for: readers }: Pick<DocsPageInfo, "url" | "for">, menu: readonly MenuGroup[] | null): boolean => ![readers].flat().includes("program") || (menu !== null && has(menu, url));

export type Found = { id: string; url: string; content: string; type: string };

/** Search results on pages in this reader's menu. A result's address can end in a heading. */
export function onlyOpen<T extends { url: string }>(results: readonly T[], menu: readonly MenuGroup[]): T[] {
  const open = new Set(menu.flatMap(({ pages }) => pages.map(({ url }) => url)));
  return results.filter(({ url }) => open.has(url.split("#")[0]!));
}
