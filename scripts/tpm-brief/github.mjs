// Reads issues and milestone changes from GitHub. Read only.

import { FEATURE_LABEL } from "./teams.mjs";

const MOST_EVENT_PAGES = 30;

/** @param {{ repo: string, token: string, base?: string }} settings */
export function githubReader({ repo, token, base = "https://api.github.com" }, fetcher = fetch) {
  const page = async (path, number) => {
    const response = await fetcher(`${base}/repos/${repo}${path}${path.includes("?") ? "&" : "?"}per_page=100&page=${number}`, {
      headers: { accept: "application/vnd.github+json", authorization: `Bearer ${token}`, "x-github-api-version": "2022-11-28" },
    });
    if (!response.ok) throw new Error(`GitHub answered ${response.status} for ${path.split("?")[0]}`);
    return response.json();
  };

  return {
    /** Every planned feature, open and closed. */
    async featureIssues() {
      const issues = [];
      for (let number = 1; ; number += 1) {
        const batch = await page(`/issues?state=all&labels=${encodeURIComponent(FEATURE_LABEL)}`, number);
        issues.push(...batch);
        if (batch.length < 100) return issues;
      }
    },
    /** Issue events back to a time. GitHub gives the newest first. */
    async eventsSince(since) {
      const events = [];
      for (let number = 1; number <= MOST_EVENT_PAGES; number += 1) {
        const batch = await page("/issues/events", number);
        events.push(...batch.filter((event) => event.created_at > since));
        if (batch.length < 100 || batch.at(-1).created_at <= since) return events;
      }
      console.warn(`Stopped after ${MOST_EVENT_PAGES} pages of events, so an older move may be missing.`);
      return events;
    },
  };
}
