// Asks Cloudflare for what it keeps about the platform (docs/platform-dashboard.md). Server only: the token stays here, and it may only read.

import { stringVar, type RuntimeEnv } from "../env";

const TIMEOUT_MS = 8_000;

export type Connection = { account: string; token: string; /** Which Worker, so staging doesn't show production's. */ worker: string };

export function connectionOf(env: RuntimeEnv): Connection | null {
  const [account, token, worker] = [stringVar(env, "CLOUDFLARE_ANALYTICS_ACCOUNT_ID"), stringVar(env, "CLOUDFLARE_ANALYTICS_TOKEN"), stringVar(env, "WORKER_NAME")];
  return account && token && worker && /^[0-9a-f]{32}$/.test(account) && /^[a-z0-9-]+$/.test(worker) ? { account, token, worker } : null;
}

/** Throws when there's no answer to use. `onStatus` gets the status of the answer, for the log. */
export async function askCloudflare({ account, token }: Connection, path: string, body: string, fetcher: typeof fetch, onStatus: (status: number) => void): Promise<unknown> {
  const response = await fetcher(`https://api.cloudflare.com/client/v4/accounts/${account}/${path}`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, accept: "application/json", ...(body.startsWith("{") ? { "content-type": "application/json" } : {}) },
    body,
    // A redirect could take the token to another address.
    redirect: "manual",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  onStatus(response.status);
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    throw new Error("Cloudflare refused");
  }
  return response.json();
}
