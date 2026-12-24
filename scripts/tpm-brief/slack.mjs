// Posts a message through a Slack incoming webhook. The webhook's address is a
// secret, so it never goes into an error or a log.

/** @param {string | undefined} value */
export function webhookFrom(value) {
  const url = value?.trim();
  if (!url) throw new Error("There's no Slack webhook. Add the TPM_BRIEF_SLACK_WEBHOOK secret (docs/tpm-brief.md).");
  if (!/^https:\/\/hooks\.slack\.com\/|^http:\/\/(localhost|127\.0\.0\.1):/.test(url)) throw new Error("TPM_BRIEF_SLACK_WEBHOOK isn't a Slack webhook address.");
  return url;
}

/**
 * Each team's Slack thread, from the TPM_BRIEF_THREADS variable. A team without one gets a new message in the channel.
 * @returns {Record<string, string>}
 */
export function threadsFrom(value) {
  if (!value?.trim()) return {};
  let threads;
  try {
    threads = JSON.parse(value);
  } catch {
    throw new Error("TPM_BRIEF_THREADS isn't JSON.");
  }
  const wrong = Object.entries(threads ?? {}).find(([, thread]) => typeof thread !== "string" || !/^\d+\.\d+$/.test(thread));
  if (typeof threads !== "object" || threads === null || wrong) throw new Error('TPM_BRIEF_THREADS should look like {"events": "1801234567.123456"}.');
  return threads;
}

/** Throws when Slack says no, and with `unknown` set when it never answered and may have posted. */
export async function postToSlack(webhook, text, thread, fetcher = fetch) {
  let response;
  try {
    response = await fetcher(webhook, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text, unfurl_links: false, unfurl_media: false, ...(thread ? { thread_ts: thread } : {}) }),
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    // No second try: the first may have arrived, and a team would get the brief twice.
    throw Object.assign(new Error("Slack didn't answer"), { unknown: true });
  }
  if (!response.ok) throw new Error(`Slack answered ${response.status}`);
}
