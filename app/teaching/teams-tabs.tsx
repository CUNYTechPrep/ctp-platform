import { PageTabs } from "@/components/ctp/page-tabs";
import { siteMenu } from "@/lib/nav/site-menu";

const [WORK, TIMELINE] = ["/me/teams/work", "/me/teams/timeline"];

/** The pages about teams for whoever looks after them, which share one entry of the menu. The two about a board keep it, and its section. */
export async function TeamsTabs({ current, board, section }: { current: string; board?: string; section?: string | null }) {
  const query = new URLSearchParams({ ...(board && { board }), ...(section && { section }) });
  const { teams } = await siteMenu();
  return <PageTabs label="Teams" pages={teams.map((page) => (query.size > 0 && (page.url === WORK || page.url === TIMELINE) ? { ...page, url: `${page.url}?${query}` } : page))} current={query.size > 0 ? `${current}?${query}` : current} />;
}
