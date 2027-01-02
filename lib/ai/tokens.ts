// The names and shapes of what the token pages show. Without the database, so the
// stories can use it. lib/ai/token-use.ts does the counting.

/** In the order the pages show them. */
export const TOKEN_FEATURES = {
  INTERVIEWER: "Interviewer",
  FEEDBACK: "Feedback",
  HINTS: "Hints",
  DRAWING: "Describing a drawing",
  LOG: "Reading an agent log",
  TRYING: "TAs and instructors trying the interviewer",
  BRAINSTORM: "Planning board",
} as const;
export type TokenFeature = keyof typeof TOKEN_FEATURES;
/** The ones that are fellows doing homework. */
export const HOMEWORK_FEATURES = ["INTERVIEWER", "FEEDBACK", "HINTS", "DRAWING", "LOG"] as const satisfies TokenFeature[];

export const PERIODS = [7, 30, 90] as const;
export type Period = (typeof PERIODS)[number];
export const toPeriod = (value: string | undefined): Period => PERIODS.find((days) => String(days) === value) ?? 30;

export type Used = { requests: number; tokensIn: number; tokensOut: number; /** The parts of `tokensIn` that Claude read from its cache and put there. Null when no answer said, which isn't 0. */ tokensCached: number | null; tokensStored: number | null; /** The `tokensIn` of the answers that did say what was read. */ cachedOf: number; people: number };
export const total = ({ tokensIn, tokensOut }: Pick<Used, "tokensIn" | "tokensOut">) => tokensIn + tokensOut;

/** Together. What wasn't reported stays out of the cached counts, and is null when none of them was. */
export function sumUsed(all: Used[]): Used {
  const sum = (pick: (used: Used) => number) => all.reduce((so, used) => so + pick(used), 0);
  const known = (pick: (used: Used) => number | null) => (all.some((used) => pick(used) !== null) ? sum((used) => pick(used) ?? 0) : null);
  return { requests: sum((used) => used.requests), tokensIn: sum((used) => used.tokensIn), tokensOut: sum((used) => used.tokensOut), tokensCached: known((used) => used.tokensCached), tokensStored: known((used) => used.tokensStored), cachedOf: sum((used) => used.cachedOf), people: sum((used) => used.people) };
}

/** Tokens in and out together, for each kind of help that was used. */
export type PerFeature = Partial<Record<TokenFeature, number>>;

export type PlatformTokens = {
  all: Used;
  /** Every day of the period, also the ones with nothing. */
  days: { day: string; used: Used; features: PerFeature }[];
  features: { feature: TokenFeature; used: Used }[];
  items: { itemId: string; week: number; title: string; used: Used; features: PerFeature }[];
  /** The Planning boards, by week and team, among the teams of the tracks the reader looks after. Never by person. */
  brainstorms: { /** Its Monday. */ from: string; teamId: string; team: string; used: Used }[];
  /** The ten who used the most, among the people the reader looks after. */
  people: { userId: string; name: string | null; used: Used }[];
};

export type HomeworkTokens = { itemId: string; week: number; title: string; used: Used; features: PerFeature };
