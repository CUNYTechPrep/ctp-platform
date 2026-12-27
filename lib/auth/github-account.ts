// Finds a GitHub account by its login. A login can change, and the
// account's number never does. So invitations and sections store the number, and sign-in matches on it (lib/auth/store.ts).

import { z } from "zod";

import { errorKind, logError } from "../observability/log";

export type GitHubAccount = { /** The number, as text, like Better Auth stores it in accounts.accountId. */ id: string; login: string; name: string | null };
export type FoundGitHubAccount = { ok: true; account: GitHubAccount } | { ok: false; reason: "missing" | "unavailable" };
export type FindGitHubAccount = (login: string) => Promise<FoundGitHubAccount>;

const answer = z.object({ id: z.number().int().positive(), login: z.string().min(1), name: z.string().nullish(), type: z.string() });

/** What staff read when there is no account to store. */
export const gitHubProblem = (login: string, reason: "missing" | "unavailable") =>
  reason === "missing" ? `GitHub has no person called ${login}. Check the spelling.` : "GitHub didn't answer, so we couldn't check the login. Try again in a minute.";

/**
 * Asks GitHub's public API. The OAuth app's id and secret give it the app's own
 * limit of requests. Without them it's 60 an hour for the whole network.
 */
export function gitHubAccounts(app: { clientId: string; clientSecret: string } | null, send: typeof fetch = fetch): FindGitHubAccount {
  return async (login) => {
    try {
      const response = await send(`https://api.github.com/users/${encodeURIComponent(login)}`, {
        headers: {
          accept: "application/vnd.github+json",
          "user-agent": "ctp-platform",
          ...(app ? { authorization: `Basic ${btoa(`${app.clientId}:${app.clientSecret}`)}` } : {}),
        },
        signal: AbortSignal.timeout(10_000),
      });
      if (response.status === 404) return { ok: false, reason: "missing" };
      if (!response.ok) {
        logError("github: couldn't look up a login", { status: response.status });
        return { ok: false, reason: "unavailable" };
      }
      const { id, login: name, name: fullName, type } = answer.parse(await response.json());
      // An organization can't sign in.
      if (type !== "User") return { ok: false, reason: "missing" };
      return { ok: true, account: { id: String(id), login: name.toLowerCase(), name: fullName?.trim() || null } };
    } catch (error) {
      logError("github: couldn't look up a login", { error: errorKind(error) });
      return { ok: false, reason: "unavailable" };
    }
  };
}
