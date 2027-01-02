// Every feature flag on the platform, by the name the code asks for, with what it turns on. A new flag is a line here, in the PR that uses
// it: `isFlagEnabled` takes no other name, and /platform/flags shows it once that's deployed, off for everyone. docs/experiments.md
//
// A locked flag also works and shows without a line here, so staff can always turn it off.
//
// Start the name with the feature, like events_waitlist. Protected code uses it? Then it goes in locked-flags.ts too.

export const FLAGS = {
  brainstorm: "The Planning board of the teams whose staff turned it on. It asks the AI, which costs money. Turning this off closes every board, and what's on them stays.",
  pick_work: "What a team puts on its GitHub issues from its pages, apart from the Planning board: the work it picks on the plan, New issue, and Take it on Shared issues. Off leaves lists to read and links to GitHub.",
  take_from_team: "Take it on Shared issues, also for an issue that another team of the same app has and didn't start. It needs Pick work too. Off leaves those with “Ask them first”.",
  practice_new_welcome: "Made up, to try rollouts with. Nothing on the platform uses it.",
  practice_short_profile: "Made up, with an A/B test. Nothing on the platform uses it.",
} as const satisfies Record<string, string>;

export type FlagKey = keyof typeof FLAGS;

export const isListed = (key: string): key is FlagKey => Object.hasOwn(FLAGS, key);

/** The made-up ones are only shown where `pnpm db:seed` ran, so never on the live site. */
export const isPractice = (key: string) => key.startsWith("practice_");
