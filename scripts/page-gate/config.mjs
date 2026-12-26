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
  { id: "partner", label: "EPL partner", email: "tomas.reyes@example.com" },
  { id: "staff", label: "staff", email: "carlos.benitez@example.com" },
];

export const COMBOS = {
  "desktop-light": { width: 1280, height: 800, scheme: "light" },
  "desktop-dark": { width: 1280, height: 800, scheme: "dark" },
  "mobile-light": { width: 390, height: 844, scheme: "light" },
  "mobile-dark": { width: 390, height: 844, scheme: "dark" },
};

/** The seed's profiles that the expectations open, by the address prisma/seed.ts gives them. The gate stops early if they are missing. */
export const PROFILES = { daniel: "8e2f7a34-61bd-4f0c-b3a9-1c5d9e4f7022", maya: "5b0c6f0e-3d1a-4c57-9a52-0f6a2d7e8b11", carlos: "2f9a5e6c-7b48-4d1e-a0c3-9d2b7f6e1044", partner: "91c6d4f2-e58b-4a7d-8f30-7e1a4b9c5066", guest: "3a7f8c1d-b926-4e5a-a48c-5f0d6e2b7077" };
export const REQUIRED_PROFILES = Object.values(PROFILES);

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
