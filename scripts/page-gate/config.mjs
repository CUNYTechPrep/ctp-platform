// Fixed inputs for the page-error gate: who the viewers are, the viewports and
// themes, and the seeded rows the gate needs. Seed data comes from
// prisma/seed.ts (run `pnpm db:seed`).

export const SESSION_COOKIE = "better-auth.session_token";

/** Prefix of the user agent that marks the sessions the gate creates (each run appends its run id). */
export const GATE_USER_AGENT = "ctp-page-gate";

/**
 * The viewers the gate signs in as. Signed-in viewers are seeded accounts; the
 * gate writes a session row for each one and signs the cookie with
 * BETTER_AUTH_SECRET (see database.mjs). No GitHub or email is involved.
 */
export const VIEWERS = [
  { id: "signed-out", label: "signed out", email: null },
  { id: "guest", label: "guest", email: "guest.visitor@example.com" },
  { id: "fellow", label: "platform user (fellow)", email: "maya.okafor@example.com" },
  { id: "staff", label: "staff", email: "carlos.benitez@example.com" },
];

export const COMBOS = {
  "desktop-light": { width: 1280, height: 800, scheme: "light" },
  "desktop-dark": { width: 1280, height: 800, scheme: "dark" },
  "mobile-light": { width: 390, height: 844, scheme: "light" },
  "mobile-dark": { width: 390, height: 844, scheme: "dark" },
};

/** Profile slugs the expectations refer to. The gate stops early if they are missing. */
export const REQUIRED_PROFILES = ["daniel-park", "maya-okafor", "guest-visitor"];

/**
 * Seeded homework the expectations open, as {work:maya} in a path. The gate
 * looks its id up, because the seed leaves work alone that a developer already
 * did by hand.
 */
export const SEEDED_WORK = {
  maya: { problem: "longest-name", by: "maya.okafor@example.com" },
  "somebody else": { problem: "longest-name", notBy: "maya.okafor@example.com" },
  "a drawing": { problem: "vet-office", notBy: "maya.okafor@example.com" },
};

/** Top-level directories that the self-test copy leaves out. */
export const COPY_SKIP = new Set(["node_modules", "dist", ".git", ".wrangler", ".vinext", ".next", ".cloudflare", ".gate-selftest", "page-gate-report"]);
