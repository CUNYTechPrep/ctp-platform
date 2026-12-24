// Reads issues, milestone changes and open pull requests from GitHub. Read only.

import { PULL_REQUESTS_QUERY } from "./pull-requests.mjs";
import { FEATURE_LABEL } from "./teams.mjs";

const MOST_EVENT_PAGES = 30;
// A request that hangs would hold up every team's brief.
const TIMEOUT_MS = 20_000;

/** @param {{ repo: string, token: string, base?: string, graphql?: string }} settings */
export function githubReader({ repo, token, base = "https://api.github.com", graphql = "https://api.github.com/graphql" }, fetcher = fetch) {
  const page = async (path, number) => {
    const response = await fetcher(`${base}/repos/${repo}${path}${path.includes("?") ? "&" : "?"}per_page=100&page=${number}`, {
      headers: { accept: "application/vnd.github+json", authorization: `Bearer ${token}`, "x-github-api-version": "2022-11-28" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`GitHub answered ${response.status} for ${path.split("?")[0]}`);
    return response.json();
  };

  return {
    /** Every open pull request with its reviews. GraphQL, because REST doesn't say which comments are resolved. */
    async openPullRequests() {
      const [owner, name] = repo.split("/");
      const nodes = [];
      for (let after = null; ; ) {
        const response = await fetcher(graphql, {
          method: "POST",
          headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
          body: JSON.stringify({ query: PULL_REQUESTS_QUERY, variables: { owner, name, after } }),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        if (!response.ok) throw new Error(`GitHub answered ${response.status} for pull requests`);
        const { data, errors } = await response.json();
        if (errors?.length || !data?.repository) throw new Error(`GitHub couldn't read pull requests: ${errors?.[0]?.message ?? "no answer"}`);
        const { pageInfo, nodes: batch } = data.repository.pullRequests;
        nodes.push(...batch);
        if (!pageInfo.hasNextPage) return nodes;
        after = pageInfo.endCursor;
      }
    },
    /** Every planned feature, open and closed. */
    async featureIssues() {
      const issues = [];
      for (let number = 1; ; number += 1) {
        const batch = await page(`/issues?state=all&labels=${encodeURIComponent(FEATURE_LABEL)}`, number);
        issues.push(...batch);
        if (batch.length < 100) return issues;
      }
    },
    /** Issue events back to a time, or null when there are too many to get there. GitHub gives the newest first. */
    async eventsSince(since) {
      const events = [];
      for (let number = 1; number <= MOST_EVENT_PAGES; number += 1) {
        const batch = await page("/issues/events", number);
        events.push(...batch.filter((event) => event.created_at > since));
        if (batch.length < 100 || batch.at(-1).created_at <= since) return events;
      }
      console.warn(`Stopped after ${MOST_EVENT_PAGES} pages of events, so these briefs don't say what moved.`);
      return null;
    },
  };
}
