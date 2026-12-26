// Search engines may open a page, but not list it or follow its links. Every
// response says so: worker/index.ts adds this to what the app answers, and the
// build writes it for the static files (scripts/runner-assets/plugin.ts).
// What crawlers may open at all is in public/robots.txt.

export const ROBOTS_HEADER = "X-Robots-Tag";
export const ROBOTS_RULE = "noindex, nofollow, noarchive";

/** The same response, asking not to be listed. A copy, because some responses can't be changed. */
export function keepOutOfSearch(response: Response): Response {
  const copy = new Response(response.body, response);
  copy.headers.set(ROBOTS_HEADER, ROBOTS_RULE);
  return copy;
}
