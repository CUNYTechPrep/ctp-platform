// The platform teams that have a Slack channel. The same ids as in scripts/tpm-brief/teams.mjs.

export const SLACK_TEAMS = ["admin", "showcase", "partners", "events", "matching"] as const;
export type SlackTeam = (typeof SLACK_TEAMS)[number];

/** A public or private channel. A person starts with U, and a direct message with D, so nothing goes to one of those. */
const CHANNEL = /^C[A-Z0-9]{6,20}$/;

/** Reads SLACK_CHANNELS: "events=C0123456789, admin=C0987654321". A part that isn't right is left out. */
export function readChannels(setting: string | undefined): Partial<Record<SlackTeam, string>> {
  const pairs = (setting ?? "").split(",").map((part) => part.split("=").map((each) => each.trim()));
  return Object.fromEntries(pairs.filter(([team, channel, ...rest]) => (SLACK_TEAMS as readonly string[]).includes(team ?? "") && CHANNEL.test(channel ?? "") && rest.length === 0));
}
