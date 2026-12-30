// The settings for the practice router (scripts/homework/stand-in-router.mjs). Not secrets: it only listens on this
// computer, it has no real AI behind it, and it takes any word as a token.

export const PRACTICE_PORT = 8790;
const WORD = "practice";

export const practiceSettings = (port = PRACTICE_PORT, model = "stand-in") => ({
  CLASSROOM_ROUTER_URL: `http://127.0.0.1:${port}/v1`,
  CLASSROOM_ROUTER_KEY: WORD,
  CLASSROOM_ROUTER_MODEL: model,
  CLASSROOM_ROUTER_USAGE_URL: `http://127.0.0.1:${port}/admin/keys`,
  ...Object.fromEntries(["USAGE", "CREATE", "PAUSE", "LIMITS", "BACKENDS", "VOICES", "SCOPES", "BROUGHT"].map((name) => [`CLASSROOM_ROUTER_${name}_TOKEN`, WORD])),
});

/** These settings are the practice router's own, so `pnpm local` starts it. */
export const isPractice = (values) => values.CLASSROOM_ROUTER_KEY === WORD && values.CLASSROOM_ROUTER_URL === practiceSettings().CLASSROOM_ROUTER_URL;
