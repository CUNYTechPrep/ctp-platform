// The parts of GitHub's API that the check needs.

export function githubClient({ repo, token, base = "https://api.github.com", fetcher = fetch }) {
  async function ask(url, { method = "GET", body, auth = token } = {}) {
    const response = await fetcher(url, {
      method,
      headers: { accept: "application/vnd.github+json", authorization: `Bearer ${auth}`, "x-github-api-version": "2022-11-28", ...(body ? { "content-type": "application/json" } : {}) },
      body: body && JSON.stringify(body),
    });
    if (!response.ok) throw new Error(`GitHub answered ${response.status} to ${method} ${new URL(url).pathname}`);
    return response;
  }
  const call = async (path, options) => (await ask(`${base}/repos/${repo}${path}`, options)).json();
  /** Every page, or an error. Half a list could hide the one review or push that matters. */
  async function all(path) {
    const found = [];
    for (let page = 1; page <= 30; page++) {
      const items = await call(`${path}${path.includes("?") ? "&" : "?"}per_page=100&page=${page}`);
      found.push(...items);
      if (items.length < 100) return found;
    }
    throw new Error(`More than 30 pages in ${path}`);
  }

  const toPull = (pull) => ({ number: pull.number, isOpen: pull.state === "open", author: pull.user?.login ?? "", sha: pull.head.sha, branch: pull.head.ref, isBranchHere: pull.head.repo?.full_name === repo, into: pull.base.ref, asked: (pull.requested_reviewers ?? []).map(({ login }) => login), labels: (pull.labels ?? []).map(({ name }) => name) });

  return {
    pull: async (number) => toPull(await call(`/pulls/${number}`)),
    openPulls: async (into) => (await all(`/pulls?state=open&base=${encodeURIComponent(into)}`)).map(toPull),
    reviews: async (number) => (await all(`/pulls/${number}/reviews`)).map(({ user, state, commit_id, submitted_at }) => ({ user: user?.login ?? "", state, sha: commit_id, at: submitted_at })),
    /** The last time a PR got another branch to merge into, by someone or by GitHub when the old one was deleted. */
    async moved(number) {
      const last = (await all(`/issues/${number}/events`)).filter(({ event }) => event === "base_ref_changed" || event === "automatic_base_change_succeeded").sort((one, other) => Date.parse(one.created_at) - Date.parse(other.created_at)).at(-1);
      return last ? { actor: last.actor?.login ?? "", at: last.created_at } : null;
    },
    /** Who pushed to a branch since it was last made. Null when GitHub won't say or its list ends too early. */
    async pushes(branch) {
      const found = [];
      let url = `${base}/repos/${repo}/activity?ref=${encodeURIComponent(`refs/heads/${branch}`)}&per_page=100`;
      for (let page = 0; page < 10 && url; page++) {
        const response = await ask(url).catch(() => null);
        if (!response) return null;
        for (const { actor, after, activity_type } of await response.json()) {
          found.push({ actor: actor?.login ?? "", after });
          if (activity_type === "branch_creation") return found;
        }
        // The next page only has an address in this header.
        const next = /<([^>]+)>;\s*rel="next"/.exec(response.headers.get("link") ?? "")?.[1];
        url = next?.startsWith(`${base}/`) ? next : null;
      }
      return null;
    },
    comments: async (number) => (await all(`/issues/${number}/comments`)).map(({ id, body, user }) => ({ id, body: body ?? "", isBot: user?.type === "Bot" })),
    addComment: (number, body) => call(`/issues/${number}/comments`, { method: "POST", body: { body } }),
    changeComment: (id, body) => call(`/issues/comments/${id}`, { method: "PATCH", body: { body } }),
    askForReview: (number, reviewers) => call(`/pulls/${number}/requested_reviewers`, { method: "POST", body: { reviewers } }),
    addLabel: (number, label) => call(`/issues/${number}/labels`, { method: "POST", body: { labels: [label] } }),
    removeLabel: (number, label) => call(`/issues/${number}/labels/${encodeURIComponent(label)}`, { method: "DELETE" }),
    setStatus: (sha, { state, description, url }, auth) => call(`/statuses/${sha}`, { method: "POST", auth, body: { state, description: description.slice(0, 140), context: "Protected code", ...(url ? { target_url: url } : {}) } }),
  };
}
