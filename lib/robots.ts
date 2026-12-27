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

/**
 * A browser tells the next page only the site it came from, and not the address. An address can hold a sign-in
 * link, and the next request's headers can end up in a log. For a response that may be changed.
 */
export function keepAddressPrivate(response: Response): Response {
  if (!response.headers.has("Referrer-Policy")) response.headers.set("Referrer-Policy", "strict-origin");
  return response;
}
