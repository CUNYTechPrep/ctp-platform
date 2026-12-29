// The way from the platform dashboard to Cloudflare's logs. Their address can't hold a search (their docs, read on
// December 28, 2026), so a link opens the page and copies the search for its search bar.

/** ":account" lets whoever signs in there pick the account, so no id of ours is in the page. */
export const CLOUDFLARE_LOGS = "https://dash.cloudflare.com/?to=/:account/workers-and-pages/observability";

/** What to look for: the pattern of a page or a change, or the name of a problem. */
export type LogSearch = { route: string } | { problem: string };

/** In the language of that search bar. `worker` keeps staging and production apart. */
export function searchFor(worker: string, log: LogSearch): string {
  const [field, value] = "route" in log ? ["route", log.route] : ["problem", log.problem];
  return `$metadata.service = ${JSON.stringify(worker)} AND ${field} = ${JSON.stringify(value)}`;
}
