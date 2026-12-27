// The one way to post to Slack (docs/slack.md).
//
//   await postToSlack("events", { text: "Two new RSVPs for demo night.", path: "/events/demo-night" });
//
// It posts to a team's own channel, and that's all it can do: it reads nothing, writes to no person,
// and tags nobody. It never throws, so a post that doesn't work never breaks the request.

import { consumeRateLimit, createMemoryStore, type KeyValueStore } from "../auth/rate-limit";
import { safeNextPath } from "../auth/redirect";
import { kvFromEnv } from "../auth/runtime";
import { isPractice, keepSent } from "../dev-sent";
import { readRuntimeEnv, stringVar, type RuntimeEnv } from "../env";
import { logError, slackCode } from "../observability/log";
import { looksLike } from "../observability/private";
import { readChannels, SLACK_TEAMS, type SlackTeam } from "./teams";

export type SlackMessage = {
  /** Plain text. No names, no email addresses and nothing a fellow wrote: everyone in the channel sees it. */
  text: string;
  /** A page of the platform to link to, like /events/demo-night. */
  path?: string;
};

/**
 * Why nothing was posted:
 * - off: Slack isn't set up, or this team has no channel.
 * - message: the text is empty, too long, or has an address, a link or a key in it, or the path isn't a page of ours.
 * - too many: the team posted as often as it can this hour.
 * - slack: Slack said no, or didn't answer.
 */
export type SlackResult = { posted: true } | { posted: false; why: "off" | "message" | "too many" | "slack" };

export const MOST_CHARACTERS = 2_000;
export const AN_HOUR = { max: 30, windowSeconds: 60 * 60 };
const ADDRESS = "https://slack.com/api/chat.postMessage";
const TIMEOUT_MS = 3_000;

const no = (why: Extract<SlackResult, { posted: false }>["why"]): SlackResult => ({ posted: false, why });
const forgetful = createMemoryStore();

/** The three characters that Slack gives a meaning, like in <!channel>. */
const escape = (text: string) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
/** @channel, @here and @everyone stay readable, with something in between that you can't see. */
const quiet = (text: string) => text.replace(/@(?=(channel|here|everyone|group)\b)/gi, "@\u2060");

/** What goes to Slack, or null for a message that shouldn't go. */
export function slackBody(channel: string, { text, path }: SlackMessage, origin: string) {
  const said = typeof text === "string" ? quiet(text.trim()) : "";
  if (!said || said.length > MOST_CHARACTERS) return null;
  if (said.split(/\s+/).some((word) => ["email", "link", "key"].includes(looksLike(word)))) return null;
  const page = path === undefined ? null : safeNextPath(path, "");
  if (page === "" || page?.startsWith("/api/")) return null;
  const link = page === null ? null : escape(new URL(page, origin).href.replaceAll("|", "%7C"));
  return {
    channel,
    // For a notification on a phone. The blocks are what people read.
    text: escape(said),
    // plain_text shows every character as it is, so nothing in it can tag someone.
    blocks: [{ type: "section", text: { type: "plain_text", text: said, emoji: false } }, ...(link ? [{ type: "section", text: { type: "mrkdwn", text: `<${link}|Open it on the platform>` } }] : [])],
    mrkdwn: false,
    parse: "none",
    link_names: false,
    unfurl_links: false,
    unfurl_media: false,
  };
}

export async function postToSlack(
  team: SlackTeam,
  message: SlackMessage,
  { env: given, store, fetcher = fetch }: { env?: RuntimeEnv; store?: KeyValueStore; fetcher?: typeof fetch } = {},
): Promise<SlackResult> {
  try {
    const env = given ?? (await readRuntimeEnv());
    const practice = isPractice(env);
    const [token, channel, origin] = [stringVar(env, "SLACK_BOT_TOKEN"), readChannels(stringVar(env, "SLACK_CHANNELS"))[team], stringVar(env, "BETTER_AUTH_URL")];
    if (!(SLACK_TEAMS as readonly string[]).includes(team) || !origin) return no("off");
    const body = slackBody(channel ?? "C0PRACTICE", message, origin);
    if (!body) return no("message");
    const isReady = token?.startsWith("xoxb-") && channel;
    if (!practice && !isReady) return no("off");

    const kept = store ?? kvFromEnv(env) ?? forgetful;
    const { allowed } = await consumeRateLimit(kept, `slack:${team}`, AN_HOUR);
    if (!allowed) {
      logError("slack.post.too_many", { team });
      return no("too many");
    }
    if (practice) {
      await keepSent(kept, "slack", { team, text: body.blocks[0]!.text.text, link: message.path ?? null });
      return { posted: true };
    }

    const response = await fetcher(ADDRESS, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json; charset=utf-8" },
      body: JSON.stringify(body),
      // A redirect could take the token to another address.
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    // Slack says no with status 200, too.
    const reply = (await response.json().catch(() => null)) as { ok?: unknown; error?: unknown } | null;
    if (response.ok && reply?.ok === true) return { posted: true };
    logError("slack.post.refused", { team, status: response.status, slack: slackCode(reply?.error) });
  } catch (error) {
    logError("slack.post.no_answer", {}, error);
  }
  return no("slack");
}
