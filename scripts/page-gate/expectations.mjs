// Expectations for the page-error gate: what each viewer should get from each
// route. Routes come from app/ automatically; an entry here is required for
// every page and route handler, and the gate fails if one is missing (see
// docs/page-error-gate.md, "Adding an expectation").

import { ALL_COMBOS, UNKNOWN_URL, everyone, page, redirect, skip, status } from "./expect.mjs";
import { PROFILES } from "./config.mjs";

const SIGNED_IN_ONLY = {
  "signed-out": redirect("/sign-in"),
  fellow: page(),
  partner: page(),
  staff: page(),
};

const STAFF_ONLY = {
  "signed-out": redirect("/sign-in"),
  fellow: status(403),
  partner: status(403),
  staff: page(),
};

/** Every fellow, TAs and instructors, and staff with `platform.view` (lib/platform/access.test.ts has the others). */
const PLATFORM_DASHBOARD = { "signed-out": redirect("/sign-in"), fellow: page(), partner: status(403), staff: page() };

/** The code runner's own pages: fellows and staff, and TAs and instructors (lib/auth/program.ts has tests for those). */
const PROGRAM_ONLY = { "signed-out": redirect("/sign-in"), fellow: page(), partner: status(403), staff: page() };

/** The help pages for the program only. Someone else gets the page for an address that isn't there. */
const PROGRAM_HELP = { ...PROGRAM_ONLY, partner: status(404) };

/** Homework: for people in a section (the seeded fellow and staff are). Nobody else learns that it exists. */
const SECTION_ONLY = {
  "signed-out": redirect("/sign-in"),
  fellow: page(),
  partner: status(404),
  staff: page(),
};

/** Homework of a whole section: the seeded staff account is the instructor. */
const REVIEWERS_ONLY = { "signed-out": redirect("/sign-in"), fellow: status(404), partner: status(404), staff: page() };
/** An EPL partner's own page. Staff have theirs under /admin. */
const PARTNERS_ONLY = { "signed-out": redirect("/sign-in"), fellow: status(403), partner: page(), staff: status(403) };
const FELLOW_ONLY_PART = { "signed-out": redirect("/sign-in"), fellow: page(), partner: redirect("/me"), staff: redirect("/me") };
/** Whoever looks after teams. Everyone else goes to the badges, and that page decides who may see those. */
const TEAMS_ONLY = { ...REVIEWERS_ONLY, fellow: redirect("/me/teams"), partner: redirect("/me/teams") };
const NOBODY_FINDS_IT = { "signed-out": redirect("/sign-in"), fellow: status(404), partner: status(404), staff: status(404) };

/** Pages, keyed by route pattern. Each variant is one concrete URL. */
export const PAGES = {
  "/": {
    // The sign-in, and there's no home page: a signed-in viewer is sent on to their dashboard.
    variants: [{ name: "the start of the platform", path: "/", matrix: ALL_COMBOS, expect: { "signed-out": page(), fellow: redirect("/me"), partner: redirect("/me"), staff: redirect("/me") } }],
  },
  "/sign-in": {
    variants: [
      {
        name: "sign in",
        path: "/sign-in",
        matrix: ["desktop-dark", "mobile-light"],
        // A signed-in viewer is sent on to their dashboard (AFTER_SIGN_IN in lib/auth/redirect.ts).
        expect: { "signed-out": page(), fellow: redirect("/me"), partner: redirect("/me"), staff: redirect("/me") },
      },
    ],
  },
  "/sign-in/check-email": {
    variants: [{ name: "check email", path: "/sign-in/check-email", expect: everyone(page()) }],
  },
  "/invite": {
    // A link we didn't make. A signed-in viewer is sent on from there to their dashboard.
    variants: [{ name: "invitation link that isn't ours", path: "/invite?link=gate-nothing", expect: everyone(redirect("/sign-in")) }],
  },
  "/invite/[token]": {
    // The form that links had before. It goes on to /invite.
    variants: [{ name: "old invitation link", path: "/invite/gate-nothing", expect: everyone(redirect("/invite")) }],
  },
  "/sign-in/confirm": {
    variants: [
      { name: "finish signing in", path: "/sign-in/confirm?token=gate&callbackURL=%2F", matrix: ["desktop-dark", "mobile-light"], expect: everyone(page()) },
      { name: "finish signing in, without a token", path: "/sign-in/confirm", expect: { "signed-out": redirect("/sign-in"), fellow: redirect("/sign-in"), partner: redirect("/sign-in"), staff: redirect("/sign-in") } },
    ],
  },
  "/sign-in/code": {
    // Only someone who just used an email link gets the page itself. lib/auth/email-codes-db.test.ts and the stories have that.
    variants: [{ name: "type your code, without a link", path: "/sign-in/code", expect: { ...everyone(redirect("/me")), "signed-out": redirect("/sign-in") } }],
  },
  "/me": {
    variants: [
      { name: "my dashboard", path: "/me", matrix: ALL_COMBOS, expect: SIGNED_IN_ONLY },
      { name: "a partner's dashboard, with somebody else's account", path: "/me?account=anthropic:other", expect: { ...SIGNED_IN_ONLY, partner: status(404) } },
    ],
  },
  // Only a fellow has these. Everyone else goes to the first page of their dashboard.
  // Homework is on /homework. The page here is for a fellow who was dropped (lib/dashboard/pages.test.ts).
  "/me/homework": { variants: [{ name: "my homework, where it was", path: "/me/homework", expect: { ...FELLOW_ONLY_PART, fellow: redirect("/homework") } }] },
  "/me/ai": { variants: [{ name: "my AI", path: "/me/ai", matrix: ALL_COMBOS, expect: { ...FELLOW_ONLY_PART, staff: page() } }] },
  // Old addresses, for links that are out there.
  "/me/ai-help": { variants: [{ name: "my AI help, moved", path: "/me/ai-help", expect: { ...everyone(redirect("/me/ai")), "signed-out": redirect("/sign-in") } }] },
  "/me/agent-logs": { variants: [{ name: "my agent logs, moved", path: "/me/agent-logs", expect: { ...everyone(redirect("/me/ai")), "signed-out": redirect("/sign-in") } }] },
  "/me/advancement": { variants: [{ name: "my advancement", path: "/me/advancement", matrix: ALL_COMBOS, expect: FELLOW_ONLY_PART }] },
  // Seeded: Maya's collaboration claim of week 1 got a "not yet".
  "/me/advancement/claims/[id]/[part]": {
    variants: [
      { name: "every version of my claim", path: "/me/advancement/claims/{work:maya's entry}/collaboration", matrix: ALL_COMBOS, expect: FELLOW_ONLY_PART },
      { name: "a claim that isn't there", path: "/me/advancement/claims/gate-nothing/collaboration", expect: { ...FELLOW_ONLY_PART, fellow: status(404) } },
    ],
  },
  "/me/team": {
    variants: [
      { name: "my team, with its sprint", path: "/me/team", matrix: ALL_COMBOS, expect: FELLOW_ONLY_PART },
      { name: "a later sprint of my team", path: "/me/team?sprint=4", matrix: ALL_COMBOS, expect: FELLOW_ONLY_PART },
      { name: "the timeline of my app, where it was", path: "/me/team?timeline=open&show=all", expect: { ...everyone(redirect("/me/team/others")), "signed-out": redirect("/sign-in") } },
      { name: "a week's notes, where they were", path: "/me/team?week=1", expect: { ...everyone(redirect("/me/team/standup")), "signed-out": redirect("/sign-in") } },
    ],
  },
  "/me/team/backlog": { variants: [{ name: "the backlog of my team", path: "/me/team/backlog", matrix: ALL_COMBOS, expect: FELLOW_ONLY_PART }, { name: "the backlog of every team in the repo", path: "/me/team/backlog?show=all", matrix: ALL_COMBOS, expect: FELLOW_ONLY_PART }] },
  // Without the app's key, as here, it's added on GitHub.
  "/me/team/backlog/new": { variants: [{ name: "a new issue for my team", path: "/me/team/backlog/new", expect: { ...FELLOW_ONLY_PART, fellow: redirect("/me/team/backlog") } }] },
  "/me/team/standup": {
    variants: [
      { name: "the standup notes", path: "/me/team/standup", matrix: ALL_COMBOS, expect: FELLOW_ONLY_PART },
      { name: "the standup notes of one week", path: "/me/team/standup?week=1", matrix: ["desktop-light", "mobile-dark"], expect: FELLOW_ONLY_PART },
    ],
  },
  "/me/team/finish": { variants: [{ name: "finishing the sprint of my team", path: "/me/team/finish", matrix: ALL_COMBOS, expect: FELLOW_ONLY_PART }] },
  "/me/team/people": { variants: [{ name: "who's on my team", path: "/me/team/people", matrix: ALL_COMBOS, expect: FELLOW_ONLY_PART }] },
  "/me/team/others": { variants: [{ name: "the teams that mine is connected with", path: "/me/team/others?show=all", matrix: ALL_COMBOS, expect: FELLOW_ONLY_PART }] },
  "/me/team/planning": {
    variants: [
      { name: "planning the sprint: the goal", path: "/me/team/planning", matrix: ALL_COMBOS, expect: FELLOW_ONLY_PART },
      { name: "planning a later sprint", path: "/me/team/planning?sprint=4", matrix: ["desktop-light", "mobile-dark"], expect: FELLOW_ONLY_PART },
    ],
  },
  "/me/team/planning/work": { variants: [{ name: "planning the sprint: the work", path: "/me/team/planning/work", matrix: ALL_COMBOS, expect: FELLOW_ONLY_PART }] },
  "/me/team/planning/roles": { variants: [{ name: "planning the sprint: the roles", path: "/me/team/planning/roles", matrix: ALL_COMBOS, expect: FELLOW_ONLY_PART }] },
  "/me/team/planning/start": { variants: [{ name: "planning the sprint: the start", path: "/me/team/planning/start", matrix: ALL_COMBOS, expect: FELLOW_ONLY_PART }] },
  "/me/team/brainstorm": { variants: [{ name: "the planning board, where it was", path: "/me/team/brainstorm", expect: { ...everyone(redirect("/me/team/planning/work")), "signed-out": redirect("/sign-in") } }] },
  "/me/team/timeline": { variants: [{ name: "the timeline of my app, where it was", path: "/me/team/timeline?show=all", expect: { ...everyone(redirect("/me/team/others")), "signed-out": redirect("/sign-in") } }] },
  "/me/team/roles": { variants: [{ name: "who has which role", path: "/me/team/roles", expect: { ...everyone(redirect("/me/team")), "signed-out": redirect("/sign-in") } }] },
  // Also for staff, and for TAs and instructors (lib/team-badges/service-db.test.ts).
  "/me/team/roles/[role]": { variants: ["tpm", "devops", "security", "platform"].map((role) => ({ name: `the ${role} badge`, path: `/me/team/roles/${role}`, matrix: role === "devops" ? ALL_COMBOS : ["desktop-light", "mobile-dark"], expect: FELLOW_ONLY_PART })) },
  // A sprint was planned on pages of its own before.
  "/me/team/plan": {
    variants: [
      { name: "the plan of the sprint, where it was", path: "/me/team/plan?sprint=4", expect: { ...everyone(redirect("/me/team/planning")), "signed-out": redirect("/sign-in") } },
      { name: "a week's notes, where they were", path: "/me/team/plan?week=1", expect: { ...everyone(redirect("/me/team/standup")), "signed-out": redirect("/sign-in") } },
    ],
  },
  "/me/team/plan/roles": { variants: [{ name: "the roles of the plan, where they were", path: "/me/team/plan/roles", expect: { ...everyone(redirect("/me/team/planning/roles")), "signed-out": redirect("/sign-in") } }] },
  "/me/team/plan/start": { variants: [{ name: "the start of the sprint, where it was", path: "/me/team/plan/start", expect: { ...everyone(redirect("/me/team/planning/start")), "signed-out": redirect("/sign-in") } }] },
  "/me/teams/work/[team]": {
    variants: [
      { name: "the plan of a team I look after", path: "/me/teams/work/seed-night-owls", matrix: ["desktop-light", "mobile-dark"], expect: REVIEWERS_ONLY },
      { name: "a week of a team I look after", path: "/me/teams/work/seed-night-owls?week=3", matrix: ["desktop-dark", "mobile-light"], expect: REVIEWERS_ONLY },
      { name: "a later sprint of a team I look after", path: "/me/teams/work/seed-night-owls?sprint=2", matrix: ["desktop-light", "mobile-dark"], expect: REVIEWERS_ONLY },
      { name: "the plan of no team", path: "/me/teams/work/gate-nothing", expect: { ...REVIEWERS_ONLY, staff: status(404) } },
      { name: "a team with its notes open", path: "/me/teams/work/seed-night-owls?notes=open", matrix: ["desktop-light", "mobile-dark"], expect: REVIEWERS_ONLY },
    ],
  },
  "/me/teams/work": {
    variants: [
      { name: "every team this week", path: "/me/teams/work", matrix: ALL_COMBOS, expect: TEAMS_ONLY },
      { name: "with the notes open, the most worried first", path: "/me/teams/work?week=1&by=worried&notes=open", matrix: ["desktop-light", "mobile-dark"], expect: TEAMS_ONLY },
      { name: "with the timeline open", path: "/me/teams/work?timeline=open&show=all", matrix: ALL_COMBOS, expect: TEAMS_ONLY },
      { name: "a section that isn't there", path: "/me/teams/work?section=gate", expect: { ...TEAMS_ONLY, staff: status(404) } },
    ],
  },
  "/me/teams/timeline": { variants: [{ name: "the timeline of every team, where it was", path: "/me/teams/timeline", expect: { ...everyone(redirect("/me/teams/work")), "signed-out": redirect("/sign-in") } }] },
  "/me/teams": { variants: [{ name: "every team's badges", path: "/me/teams", matrix: ALL_COMBOS, expect: { ...FELLOW_ONLY_PART, staff: page() } }] },
  "/me/teams/recap": { variants: [{ name: "the recap of a sprint", path: "/me/teams/recap", matrix: ["desktop-light", "mobile-dark"], expect: { ...FELLOW_ONLY_PART, staff: page() } }] },
  // Badges had a page of their own before.
  "/me/badges": { variants: [{ name: "the old badges page", path: "/me/badges", expect: { ...everyone(redirect("/me/advancement")), "signed-out": redirect("/sign-in") } }] },
  // The gate has no router, so nobody can make a key: the page for a new one goes back to the list, which says so.
  "/me/keys": { variants: [{ name: "my keys, moved", path: "/me/keys", expect: { ...everyone(redirect("/me/ai")), "signed-out": redirect("/sign-in") } }] },
  "/me/keys/new": { variants: [{ name: "a new key", path: "/me/keys/new", expect: { ...FELLOW_ONLY_PART, fellow: redirect("/me/ai"), staff: redirect("/me/ai") } }] },
  // Only for someone who can sign in with GitHub and with email links. Nobody here can do both, and the stories have it.
  "/me/authenticator": { variants: [{ name: "my authenticator app", path: "/me/authenticator", expect: { ...everyone(redirect("/me/profile")), "signed-out": redirect("/sign-in") } }] },
  "/me/profile": {
    variants: [{ name: "profile editor", path: "/me/profile", matrix: ["desktop-dark", "mobile-light"], expect: SIGNED_IN_ONLY }],
  },
  "/people/me": {
    variants: [{ name: "my own profile", path: "/people/me", expect: { "signed-out": redirect("/sign-in"), fellow: redirect(`/people/${PROFILES.maya}`), partner: redirect(`/people/${PROFILES.partner}`), staff: redirect(`/people/${PROFILES.carlos}`) } }],
  },
  "/people/[id]": {
    variants: [
      {
        name: "public profile",
        path: `/people/${PROFILES.daniel}`,
        matrix: ["desktop-light", "mobile-dark"],
        expect: everyone(page()),
      },
      {
        // PLATFORM: hidden from signed-out visitors (404, not 403).
        name: "platform profile (owner is the fellow)",
        path: `/people/${PROFILES.maya}`,
        expect: { "signed-out": status(404), fellow: page(), partner: page(), staff: page() },
      },
      {
        // PRIVATE: owner (the partner) and staff only.
        name: "private profile (owner is the partner)",
        path: `/people/${PROFILES.partner}`,
        expect: { "signed-out": status(404), fellow: status(404), partner: page(), staff: page() },
      },
    ],
  },
  "/projects/[id]": {
    variants: [
      { name: "a team's project", path: "/projects/seed-night-owls", matrix: ALL_COMBOS, expect: everyone(page()) },
      { name: "no such project", path: "/projects/gate-nobody", expect: everyone(status(404)) },
    ],
  },
  "/people/[id]/private": { variants: [{ name: "a fellow's homework and AI help, where they were", path: `/people/${PROFILES.maya}/private`, expect: { ...everyone(redirect(`/fellows/${PROFILES.maya}`)), partner: redirect(`/fellows/${PROFILES.maya}`, 404), "signed-out": redirect("/sign-in") } }] },
  "/fellows": {
    variants: [
      { name: "the fellows, on who's ready", path: "/fellows", matrix: ALL_COMBOS, expect: STAFF_ONLY },
      { name: "everyone", path: "/fellows?show=all", matrix: ["desktop-dark", "mobile-light"], expect: STAFF_ONLY },
      { name: "a fellow nobody has heard of", path: "/fellows?q=gate-nobody", expect: STAFF_ONLY },
      { name: "who misses an entry", path: "/fellows?missing=1", expect: STAFF_ONLY },
      { name: "who's ready with the evidence", path: "/fellows?ready=2", expect: STAFF_ONLY },
      { name: "role badges to give", path: "/fellows?role=any", expect: STAFF_ONLY },
      { name: "who's worth a check-in", path: "/fellows?check=1", matrix: ["desktop-light", "mobile-dark"], expect: STAFF_ONLY },
      { name: "a page that isn't there", path: "/fellows?page=9000", expect: { ...STAFF_ONLY, staff: redirect("/fellows") } },
    ],
  },
  "/fellows/[id]": {
    // The seeded staff account is also an instructor, so it has every part.
    variants: [
      { name: "everything about a fellow", path: `/fellows/${PROFILES.maya}`, matrix: ALL_COMBOS, expect: { "signed-out": redirect("/sign-in"), fellow: redirect("/me"), partner: status(404), staff: page() } },
      { name: "the same from the list, by part", path: "/fellows/{user:maya.okafor@example.com}?by=part", expect: { "signed-out": redirect("/sign-in"), fellow: redirect("/me"), partner: status(404), staff: page() } },
      { name: "someone who isn't a fellow", path: `/fellows/${PROFILES.daniel}`, expect: NOBODY_FINDS_IT },
      { name: "nobody", path: "/fellows/gate-nobody", expect: NOBODY_FINDS_IT },
    ],
  },
  "/directory": {
    variants: [
      { name: "directory", path: "/directory", matrix: ["desktop-dark", "mobile-light"], expect: SIGNED_IN_ONLY },
    ],
  },
  "/admin": {
    variants: [{ name: "the list of links that was here", path: "/admin", expect: { ...STAFF_ONLY, staff: redirect("/admin/people") } }],
  },
  "/admin/invitations": {
    variants: [
      { name: "invite people", path: "/admin/invitations", matrix: ["desktop-dark", "mobile-light"], expect: STAFF_ONLY },
      { name: "an old link to the list", path: "/admin/invitations?status=pending", expect: { ...STAFF_ONLY, staff: redirect("/admin/invitations/sent") } },
    ],
  },
  "/admin/invitations/sent": {
    variants: [
      { name: "sent invitations", path: "/admin/invitations/sent", matrix: ["desktop-light", "mobile-dark"], expect: STAFF_ONLY },
      { name: "open invitations", path: "/admin/invitations/sent?status=pending", expect: STAFF_ONLY },
    ],
  },
  "/admin/people": {
    variants: [
      { name: "people", path: "/admin/people", matrix: ["desktop-light", "mobile-dark"], expect: STAFF_ONLY },
      { name: "somebody nobody has heard of", path: "/admin/people?q=gate-nobody", expect: STAFF_ONLY },
      { name: "removed accounts", path: "/admin/people?show=closed", expect: STAFF_ONLY },
      { name: "people by filters", path: "/admin/people?role=FELLOW&track=WEB_DEV&team=none&key=no&can=billing.view", matrix: ["desktop-light", "mobile-dark"], expect: STAFF_ONLY },
    ],
  },
  "/admin/people/closed/[id]": {
    variants: [
      { name: "what's kept of a removed account", path: "/admin/people/closed/seed-closed-account", matrix: ["desktop-light", "mobile-dark"], expect: STAFF_ONLY },
      { name: "nobody", path: "/admin/people/closed/gate-nobody", expect: { ...STAFF_ONLY, staff: status(404) } },
    ],
  },
  "/admin/cohorts": {
    variants: [
      { name: "the cohort that's running", path: "/admin/cohorts", expect: { ...STAFF_ONLY, staff: redirect("/admin/cohorts/c12") } },
      { name: "all cohorts", path: "/admin/cohorts?all=1", matrix: ["desktop-light", "mobile-dark"], expect: STAFF_ONLY },
    ],
  },
  "/admin/cohorts/[slug]": {
    variants: [
      { name: "the current cohort", path: "/admin/cohorts/c12", matrix: ["desktop-dark", "mobile-light"], expect: STAFF_ONLY },
      { name: "the spring semester of the current cohort", path: "/admin/cohorts/c12?semester=spring", matrix: ["desktop-light", "mobile-dark"], expect: STAFF_ONLY },
      { name: "a cohort that's over", path: "/admin/cohorts/c11", matrix: ["desktop-light"], expect: STAFF_ONLY },
      { name: "a cohort nobody has heard of", path: "/admin/cohorts/gate-nothing", expect: { ...STAFF_ONLY, staff: status(404) } },
    ],
  },
  "/admin/cohorts/[slug]/partners": {
    variants: [
      { name: "the EPL partners of a cohort", path: "/admin/cohorts/c12/partners", matrix: ["desktop-light", "mobile-dark"], expect: STAFF_ONLY },
      { name: "a cohort nobody has heard of", path: "/admin/cohorts/gate-nothing/partners", expect: { ...STAFF_ONLY, staff: status(404) } },
    ],
  },
  "/admin/cohorts/[slug]/mentors-and-staff": {
    variants: [
      { name: "the mentors and staff of a cohort", path: "/admin/cohorts/c12/mentors-and-staff", matrix: ["desktop-dark", "mobile-light"], expect: STAFF_ONLY },
      { name: "a cohort nobody has heard of", path: "/admin/cohorts/gate-nothing/mentors-and-staff", expect: { ...STAFF_ONLY, staff: status(404) } },
    ],
  },
  "/admin/cohorts/[slug]/finish": {
    variants: [
      { name: "finish a cohort that's going on", path: "/admin/cohorts/c12/finish", matrix: ["desktop-light", "mobile-dark"], expect: STAFF_ONLY },
      { name: "finish a cohort that's over", path: "/admin/cohorts/c11/finish", matrix: ["desktop-dark"], expect: STAFF_ONLY },
      { name: "a cohort nobody has heard of", path: "/admin/cohorts/gate-nothing/finish", expect: { ...STAFF_ONLY, staff: status(404) } },
    ],
  },
  "/admin/cohorts/[slug]/teams": {
    variants: [
      { name: "the teams of the current cohort", path: "/admin/cohorts/c12/teams", matrix: ["desktop-light", "mobile-dark"], expect: STAFF_ONLY },
      { name: "the spring teams", path: "/admin/cohorts/c12/teams?semester=spring", matrix: ["desktop-dark"], expect: STAFF_ONLY },
      { name: "a cohort without teams", path: "/admin/cohorts/c11/teams", expect: STAFF_ONLY },
      { name: "a cohort nobody has heard of", path: "/admin/cohorts/gate-nothing/teams", expect: { ...STAFF_ONLY, staff: status(404) } },
    ],
  },
  "/admin/tracks/[track]": {
    variants: [
      { name: "web dev staff", path: "/admin/tracks/web-dev", matrix: ["desktop-light", "mobile-dark"], expect: STAFF_ONLY },
      { name: "a track nobody has heard of", path: "/admin/tracks/gate-nothing", expect: { ...STAFF_ONLY, staff: status(404) } },
    ],
  },
  // The levels are on /fellows now, and these send everyone on.
  "/admin/badges": { variants: [{ name: "the list, where it was", path: "/admin/badges?ready=1", expect: { ...everyone(redirect("/fellows", 403)), staff: redirect("/fellows"), "signed-out": redirect("/sign-in") } }] },
  "/admin/badges/[userId]": { variants: [{ name: "a fellow, where they were", path: "/admin/badges/gate-nobody?by=week", expect: { ...everyone(redirect("/fellows/gate-nobody", 404)), "signed-out": redirect("/sign-in") } }] },
  // The syllabus was here, and its old addresses lead to where it is now.
  "/class-docs": { variants: [{ name: "the syllabus, where it was", path: "/class-docs?week=6", expect: { ...everyone(redirect("/syllabus")), partner: redirect("/syllabus", 404), "signed-out": redirect("/sign-in") } }] },
  "/class-docs/show": { variants: [{ name: "the syllabus in class, where it was", path: "/class-docs/show?week=6", expect: { ...everyone(redirect("/syllabus/show", 404)), staff: redirect("/syllabus/show"), "signed-out": redirect("/sign-in") } }] },
  "/syllabus": {
    variants: [
      { name: "the syllabus, this week", path: "/syllabus", matrix: ALL_COMBOS, expect: SECTION_ONLY },
      { name: "another week", path: "/syllabus?week=6", matrix: ["desktop-light", "mobile-dark"], expect: SECTION_ONLY },
      { name: "a section that isn't theirs", path: "/syllabus?section=gate", expect: { ...SECTION_ONLY, fellow: status(404), staff: status(404) } },
    ],
  },
  "/syllabus/show": {
    variants: [
      { name: "the syllabus on a screen in class", path: "/syllabus/show", matrix: ALL_COMBOS, expect: REVIEWERS_ONLY },
      { name: "a week that isn't there", path: "/syllabus/show?week=gate", expect: { ...REVIEWERS_ONLY, "signed-out": status(404), staff: status(404) } },
    ],
  },
  "/class-docs/[page]": {
    variants: [
      { name: "the homework guide", path: "/class-docs/homework-guide", matrix: ALL_COMBOS, expect: SECTION_ONLY },
      { name: "the ladder", path: "/class-docs/ladder", matrix: ["desktop-light", "mobile-dark"], expect: SECTION_ONLY },
      { name: "a page that isn't there", path: "/class-docs/gate-nothing", expect: { "signed-out": status(404), fellow: status(404), partner: status(404), staff: status(404) } },
    ],
  },
  "/teaching/attendance": {
    variants: [
      { name: "the classes of a section", path: "/teaching/attendance", matrix: ["desktop-light", "mobile-dark"], expect: REVIEWERS_ONLY },
      { name: "a section that isn't there", path: "/teaching/attendance?section=gate", expect: { ...REVIEWERS_ONLY, staff: status(404) } },
    ],
  },
  "/teaching/attendance/[id]": {
    variants: [
      { name: "a class that's confirmed", path: "/teaching/attendance/{class:friday 1}", matrix: ALL_COMBOS, expect: REVIEWERS_ONLY },
      { name: "a class to confirm", path: "/teaching/attendance/{class:friday 2}", matrix: ALL_COMBOS, expect: REVIEWERS_ONLY },
      { name: "a class to come", path: "/teaching/attendance/{class:friday 5}", expect: REVIEWERS_ONLY },
      { name: "no such class", path: "/teaching/attendance/gate-nothing", /* Not an address that a class can have, so it says that before anyone signs in. */ expect: { ...REVIEWERS_ONLY, "signed-out": status(404), staff: status(404) } },
    ],
  },
  "/teaching/attendance/[id]/wheel": { variants: [{ name: "who's next", path: "/teaching/attendance/{class:friday 2}/wheel", matrix: ALL_COMBOS, expect: REVIEWERS_ONLY }] },
  // The gate's Worker is on this computer, so it's there. On production it never is (lib/attendance/made-up-class.test.ts).
  "/teaching/attendance/made-up": { variants: [{ name: "a made-up class", path: "/teaching/attendance/made-up", matrix: ALL_COMBOS, expect: REVIEWERS_ONLY }] },
  // These moved to the pages of the teams, which decide who may open them.
  "/teaching/team-notes": { variants: [{ name: "team notes, where they were", path: "/teaching/team-notes?week=1", expect: { ...everyone(redirect("/me/teams/work")), "signed-out": redirect("/sign-in") } }] },
  "/teaching/team-notes/[team]": { variants: [{ name: "a team's notes, where they were", path: "/teaching/team-notes/seed-night-owls", expect: { ...REVIEWERS_ONLY, staff: redirect("/me/teams/work/seed-night-owls") } }] },
  "/teaching/projects": {
    variants: [
      { name: "a voting list with votes", path: "/teaching/projects", matrix: ALL_COMBOS, expect: REVIEWERS_ONLY },
      { name: "a list that's still empty", path: "/teaching/projects?section=tuesday", expect: REVIEWERS_ONLY },
      { name: "a section that isn't there", path: "/teaching/projects?section=gate", expect: { ...REVIEWERS_ONLY, staff: status(404) } },
    ],
  },
  "/teaching/projects/picks/[id]": {
    variants: [
      { name: "what everyone picked", path: "/teaching/projects/picks/{section:friday}", matrix: ALL_COMBOS, expect: REVIEWERS_ONLY },
      { name: "no such section", path: "/teaching/projects/picks/gate-nothing", /* Not an address that a section can have, so it says that before anyone signs in. */ expect: { ...REVIEWERS_ONLY, "signed-out": status(404), staff: status(404) } },
    ],
  },
  "/teaching/badges": { variants: [{ name: "the list, where instructors had it", path: "/teaching/badges", expect: { ...everyone(redirect("/fellows", 403)), staff: redirect("/fellows"), "signed-out": redirect("/sign-in") } }] },
  "/teaching/badges/[userId]": { variants: [{ name: "a fellow, where instructors had them", path: "/teaching/badges/gate-nobody", expect: { ...everyone(redirect("/fellows/gate-nobody", 404)), "signed-out": redirect("/sign-in") } }] },
  "/teaching/teams": { variants: [{ name: "teams I teach", path: "/teaching/teams", matrix: ["desktop-dark", "mobile-light"], expect: STAFF_ONLY }] },
  "/admin/tokens": {
    variants: [
      { name: "tokens", path: "/admin/tokens", matrix: ["desktop-dark", "mobile-light"], expect: STAFF_ONLY },
      { name: "a period that isn't there", path: "/admin/tokens?days=gate", expect: { ...STAFF_ONLY, staff: redirect("/admin/tokens") } },
      { name: "choices that aren't there", path: "/admin/tokens?days=30&model=gate&person=gate&key=gate", expect: STAFF_ONLY },
      { name: "what the boxes send", path: "/admin/tokens?days=gate&by=gate&model=gate&person=&key=&sort=gate&order=gate", expect: { ...STAFF_ONLY, staff: redirect("/admin/tokens") } },
    ],
  },
  // Only on staging.
  "/staging/people": { variants: [{ name: "made-up people to be, off staging", path: "/staging/people", expect: { "signed-out": status(404), fellow: status(404), partner: status(404), staff: status(404) } }] },
  // The gate has no router, so these say that they aren't connected yet. The stories have the rest.
  "/partner/models": { variants: [{ name: "the models a partner offers", path: "/partner/models", matrix: ["desktop-light", "mobile-dark"], expect: PARTNERS_ONLY }] },
  "/partner/models/new": { variants: [{ name: "connecting an AI key", path: "/partner/models/new", matrix: ["desktop-dark", "mobile-light"], expect: PARTNERS_ONLY }] },
  "/partner/models/[short]": { variants: [{ name: "one of a partner's backends", path: "/partner/models/acme", expect: PARTNERS_ONLY }] },
  // The dashboard and History have what was on these.
  "/partner": {
    variants: [
      { name: "an old link to a partner's account", path: "/partner", expect: { ...PARTNERS_ONLY, partner: redirect("/me") } },
      { name: "an old link to the changes", path: "/partner?changes=limits", expect: { ...PARTNERS_ONLY, partner: redirect("/partner/history") } },
    ],
  },
  "/partner/teams": { variants: [{ name: "an old link to a partner's teams", path: "/partner/teams", expect: { ...PARTNERS_ONLY, partner: redirect("/me") } }] },
  "/partner/fellows": { variants: [{ name: "an old link to who uses the account", path: "/partner/fellows", expect: { ...PARTNERS_ONLY, partner: redirect("/me") } }] },
  "/partner/months": { variants: [{ name: "an old link to the past usage", path: "/partner/months", expect: { ...PARTNERS_ONLY, partner: redirect("/partner/history") } }] },
  "/partner/changes": { variants: [{ name: "an old link to one kind of change", path: "/partner/changes?changes=limits", expect: { ...PARTNERS_ONLY, partner: redirect("/partner/history") } }] },
  "/partner/history": {
    variants: [
      { name: "the months and the changes of an account", path: "/partner/history", matrix: ["desktop-light", "mobile-dark"], expect: PARTNERS_ONLY },
      // It looks the same as an account that doesn't exist.
      { name: "somebody else's account", path: "/partner/history?account=anthropic:other", expect: { ...PARTNERS_ONLY, partner: status(404) } },
    ],
  },
  "/admin/tokens/backends": {
    // The gate has no router, so the page says that it isn't set up. The stories have the rest.
    variants: [{ name: "model backends", path: "/admin/tokens/backends", matrix: ["desktop-light", "mobile-dark"], expect: STAFF_ONLY }],
  },
  "/admin/tokens/partners": { variants: [{ name: "the keys of partners, where they were", path: "/admin/tokens/partners", expect: { ...STAFF_ONLY, staff: redirect("/admin/tokens/backends") } }] },
  "/admin/tokens/usage": { variants: [{ name: "what each key used, where it was", path: "/admin/tokens/usage?days=7&by=key", expect: { ...STAFF_ONLY, staff: redirect("/admin/tokens") } }] },
  "/admin/tokens/keys": { variants: [{ name: "keys", path: "/admin/tokens/keys", matrix: ["desktop-dark", "mobile-light"], expect: STAFF_ONLY }] },
  "/admin/tokens/limits": { variants: [{ name: "limits and voices", path: "/admin/tokens/limits", matrix: ["desktop-dark", "mobile-light"], expect: STAFF_ONLY }] },
  "/admin/tokens/voices": { variants: [{ name: "the voices, where they were", path: "/admin/tokens/voices", expect: { ...STAFF_ONLY, staff: redirect("/admin/tokens/limits") } }] },
  "/admin/tokens/billing": {
    variants: [
      { name: "billing", path: "/admin/tokens/billing", matrix: ["desktop-dark", "mobile-light"], expect: STAFF_ONLY },
      { name: "a month that isn't there", path: "/admin/tokens/billing?month=gate", expect: STAFF_ONLY },
    ],
  },
  "/admin/tokens/homework": { variants: [{ name: "the platform's AI, where it was", path: "/admin/tokens/homework?days=7", expect: { ...STAFF_ONLY, staff: redirect("/admin/tokens") } }] },
  "/admin/audit": {
    variants: [
      { name: "audit log", path: "/admin/audit", matrix: ["desktop-light", "mobile-dark"], expect: STAFF_ONLY },
      { name: "one kind, for some days", path: "/admin/audit?kind=sections&from=2026-01-01&to=2099-12-31", expect: STAFF_ONLY },
      { name: "filters that aren't there", path: "/admin/audit?person=gate-nobody&kind=gate&from=2027-02-31&before=gate", expect: STAFF_ONLY },
    ],
  },
  "/homework": {
    // Homework isn't for a partner at all.
    variants: [
      { name: "homework", path: "/homework", matrix: ALL_COMBOS, expect: { ...SIGNED_IN_ONLY, partner: status(404) } },
      { name: "back at one week", path: "/homework?week=1#week-1", expect: { ...SIGNED_IN_ONLY, partner: status(404) } },
      { name: "the section staff picked", path: "/homework?section=tuesday", expect: { ...SIGNED_IN_ONLY, partner: status(404) } },
      { name: "a section that isn't there", path: "/homework?section=gate-nothing", expect: { ...SIGNED_IN_ONLY, partner: status(404), staff: status(404) } },
    ],
  },
  "/homework/week/[week]": {
    variants: [
      { name: "a week, moved", path: "/homework/week/1", expect: { ...everyone(redirect("/homework")), partner: redirect("/homework", 404), "signed-out": redirect("/sign-in") } },
      { name: "not a week", path: "/homework/week/first", expect: NOBODY_FINDS_IT },
    ],
  },
  "/homework/week/[week]/[slug]": {
    variants: [
      { name: "a code problem", path: "/homework/week/1/longest-name", matrix: ALL_COMBOS, expect: SECTION_ONLY },
      { name: "a weekly entry that's in", path: "/homework/week/1/self-advocacy-1", matrix: ALL_COMBOS, expect: SECTION_ONLY },
      { name: "a writing exercise", path: "/homework/week/1/library-hold", matrix: ["desktop-light", "mobile-dark"], expect: SECTION_ONLY },
      { name: "a system design exercise", path: "/homework/week/2/photo-wall", matrix: ["desktop-light", "mobile-dark"], expect: SECTION_ONLY },
      { name: "a quiz", path: "/homework/week/2/park-quiz", matrix: ["desktop-light", "mobile-dark"], expect: SECTION_ONLY },
      { name: "a set of questions", path: "/homework/week/2/snack-bar-questions", matrix: ALL_COMBOS, expect: SECTION_ONLY },
      { name: "the platform tour", path: "/homework/week/1/platform-tour", matrix: ALL_COMBOS, expect: SECTION_ONLY },
      { name: "the team tour", path: "/homework/week/2/team-tour", matrix: ALL_COMBOS, expect: SECTION_ONLY },
      { name: "project pitches and ranking", path: "/homework/week/1/project-pitches", matrix: ALL_COMBOS, expect: SECTION_ONLY },
      { name: "a design exercise", path: "/homework/week/2/vet-office", matrix: ["desktop-dark", "mobile-light"], expect: SECTION_ONLY },
    ],
  },
  "/homework/week/[week]/[slug]/claim/[part]": {
    variants: [
      { name: "a claim to send again", path: "/homework/week/1/self-advocacy-1/claim/collaboration", matrix: ALL_COMBOS, expect: { "signed-out": redirect("/sign-in"), fellow: page(), partner: status(404), staff: status(404) } },
      { name: "a part that isn't there", path: "/homework/week/1/self-advocacy-1/claim/gate-nothing", /* Not a part that an entry can have, so it says that before anyone signs in. */ expect: everyone(status(404)) },
    ],
  },
  "/homework/review": {
    variants: [
      { name: "the first section, this week", path: "/homework/review", matrix: ALL_COMBOS, expect: REVIEWERS_ONLY },
      { name: "one section, one week", path: "/homework/review?section=tuesday&week=1", expect: REVIEWERS_ONLY },
      { name: "every week together", path: "/homework/review?week=all", expect: REVIEWERS_ONLY },
    ],
  },
  "/homework/review/[id]": {
    // Seeded: Maya's work on week 1's first problem. Fellows can read their own.
    variants: [
      { name: "one fellow's work", path: "/homework/review/{work:maya}", matrix: ALL_COMBOS, expect: { ...REVIEWERS_ONLY, fellow: page() } },
      { name: "somebody else's work", path: "/homework/review/{work:somebody else}", expect: REVIEWERS_ONLY },
      { name: "a drawing somebody turned in", path: "/homework/review/{work:a drawing}", matrix: ["desktop-light", "mobile-dark"], expect: REVIEWERS_ONLY },
      { name: "work that isn't there", path: "/homework/review/gate-nothing", expect: NOBODY_FINDS_IT },
    ],
  },
  "/homework/share": {
    variants: [
      { name: "what's flagged to share", path: "/homework/share", expect: REVIEWERS_ONLY },
      { name: "flagged interview problems", path: "/homework/share?section=friday&kind=problems", matrix: ALL_COMBOS, expect: REVIEWERS_ONLY },
      { name: "a link from when the list went by review class", path: "/homework/share?review=3", expect: REVIEWERS_ONLY },
    ],
  },
  "/admin/homework": {
    variants: [{ name: "publish homework", path: "/admin/homework", matrix: ["desktop-dark", "mobile-light"], expect: REVIEWERS_ONLY }],
  },
  "/admin/homework/[id]": {
    // Version ids are made up by the database, so the gate only checks who gets in. The preview has database tests.
    variants: [{ name: "a version that isn't there", path: "/admin/homework/gate-nothing", expect: NOBODY_FINDS_IT }],
  },
  "/docs/[[...slug]]": {
    variants: [
      { name: "help, start", path: "/docs", matrix: ALL_COMBOS, expect: SIGNED_IN_ONLY },
      { name: "help, with demos", path: "/docs/interview-problems", matrix: ALL_COMBOS, expect: SIGNED_IN_ONLY },
      { name: "help, the levels", path: "/docs/levels", matrix: ["desktop-light", "mobile-dark"], expect: SIGNED_IN_ONLY },
      { name: "help, policies", path: "/docs/policies", matrix: ["desktop-dark", "mobile-light"], expect: SIGNED_IN_ONLY },
      { name: "help, policies for class and homework", path: "/docs/class-policies", matrix: ["desktop-light", "mobile-dark"], expect: PROGRAM_HELP },
      { name: "help, conduct", path: "/docs/conduct", matrix: ["desktop-dark", "mobile-light"], expect: PROGRAM_HELP },
      { name: "help, missing a class", path: "/docs/absences", matrix: ["desktop-light", "mobile-dark"], expect: PROGRAM_HELP },
      { name: "help, policies for using AI", path: "/docs/ai-policies", matrix: ["desktop-dark", "mobile-light"], expect: PROGRAM_HELP },
      { name: "help, drawing", path: "/docs/drawings", matrix: ["desktop-dark", "mobile-light"], expect: SIGNED_IN_ONLY },
      // For TAs, but a link to it opens for a fellow too. The menu is what leaves it out.
      { name: "help, for TAs", path: "/docs/who-turned-in-what", matrix: ["desktop-light", "mobile-dark"], expect: SIGNED_IN_ONLY },
      { name: "help, for EPL partners", path: "/docs/partner-account", matrix: ["desktop-light"], expect: SIGNED_IN_ONLY },
      { name: "help, the planning board", path: "/docs/planning", matrix: ["desktop-light", "mobile-dark"], expect: SIGNED_IN_ONLY },
      { name: "help, the planning board, where it was", path: "/docs/brainstorm", expect: { ...everyone(redirect("/docs/planning")), "signed-out": redirect("/sign-in") } },
      { name: "help page that isn't there", path: "/docs/gate-nothing", matrix: ["desktop-light"], expect: { "signed-out": redirect("/sign-in"), fellow: status(404), partner: status(404), staff: status(404) } },
    ],
  },
  "/platform": {
    variants: [
      { name: "platform", path: "/platform", matrix: ["desktop-dark", "mobile-light"], expect: PLATFORM_DASHBOARD },
      { name: "30 days", path: "/platform?days=30", expect: PLATFORM_DASHBOARD },
    ],
  },
  "/platform/flags": {
    variants: [{ name: "feature flags", path: "/platform/flags", matrix: ["desktop-dark", "mobile-light"], expect: PLATFORM_DASHBOARD }],
  },
  "/platform/experiments": {
    variants: [{ name: "experiments", path: "/platform/experiments", matrix: ["desktop-dark", "mobile-light"], expect: PLATFORM_DASHBOARD }],
  },
  "/platform/[feature]": {
    variants: [
      { name: "a feature's view", path: "/platform/profiles", matrix: ["desktop-light", "mobile-dark"], expect: PLATFORM_DASHBOARD },
      { name: "a feature that isn't there", path: "/platform/gate-nothing", expect: { ...PLATFORM_DASHBOARD, fellow: status(404), staff: status(404) } },
    ],
  },
  "/dev-help/[[...slug]]": {
    variants: [
      ...["", "/design", "/design/basics", "/design/ctp", "/design/homework", "/homework", "/adr"].map((name) => ({ name: `docs${name && `, ${name.slice(1)}`}`, path: `/dev-help${name}`, matrix: ALL_COMBOS, expect: SIGNED_IN_ONLY })),
      { name: "docs, with a diagram", path: "/dev-help/data-model", matrix: ["desktop-light", "mobile-dark"], expect: SIGNED_IN_ONLY },
      { name: "docs, a decision record", path: "/dev-help/adr/2026-12-26-help-pages-fumadocs-in-app", matrix: ["desktop-dark"], expect: SIGNED_IN_ONLY },
      { name: "a page of docs that isn't there", path: "/dev-help/gate-nothing", matrix: ["desktop-light"], expect: { "signed-out": redirect("/sign-in"), fellow: status(404), partner: status(404), staff: status(404) } },
    ],
  },
  // Only on your own computer, which is where the gate runs. A deployed platform says that these aren't there (lib/auth/program.ts).
  "/design-system/code-runner": {
    variants: [{ name: "code runner", path: "/design-system/code-runner", matrix: ALL_COMBOS, expect: PROGRAM_ONLY }],
  },
  "/design-system/code-runner/checks": {
    // The checks only start when someone asks for them, so the gate sees the page at rest.
    variants: [{ name: "code runner checks", path: "/design-system/code-runner/checks", expect: PROGRAM_ONLY }],
  },
  [UNKNOWN_URL]: {
    variants: [{ name: "not-found page", path: "/this-page-does-not-exist", expect: everyone(status(404)) }],
  },
};

/** Route handlers, one entry per method. */
export const APIS = [
  { route: "/api/docs-search", method: "GET", path: "/api/docs-search?query=hint", expect: { "signed-out": status(401), fellow: status(200), partner: status(200), staff: status(200) } },
  { route: "/api/dev-help-search", method: "GET", path: "/api/dev-help-search?query=token", expect: { "signed-out": status(401), fellow: status(200), partner: status(200), staff: status(200) } },
  { route: "/api/health", method: "GET", path: "/api/health", expect: everyone(status(200)) },
  { route: "/runner/frame", method: "GET", path: "/runner/frame", expect: everyone(status(200)) },
  { route: "/api/auth/[...all]", method: "GET", path: "/api/auth/get-session", expect: everyone(status(200)) },
  {
    // An empty body is refused before any email is sent.
    route: "/api/auth/[...all]",
    method: "POST",
    path: "/api/auth/sign-in/magic-link",
    expect: everyone(status(400)),
  },
  // The gate sends no form, so this ends on the sign-in page, or on the dashboard for someone who's signed in.
  { route: "/api/sign-in-link", method: "POST", path: "/api/sign-in-link", expect: everyone(status(303)) },
  // Nobody the gate signs in as is waiting for a code.
  { route: "/api/sign-in/code", method: "POST", path: "/api/sign-in/code", expect: everyone(status(401)) },
  {
    route: "/api/dev/outbox",
    method: "GET",
    path: "/api/dev/outbox?email=gate-nobody%40example.com",
    expect: everyone(status(404)),
  },
  // Nothing has gone out.
  { route: "/api/dev/sent", method: "GET", path: "/api/dev/sent", expect: everyone(status(404)) },
  // Only on staging.
  { route: "/api/staging/sign-in", method: "POST", path: "/api/staging/sign-in", expect: everyone(status(404)) },
  {
    // Off unless `pnpm local` runs the platform.
    route: "/api/dev/sign-in",
    method: "POST",
    path: "/api/dev/sign-in",
    expect: everyone(status(404)),
  },
  {
    route: "/api/avatars/[...key]",
    method: "GET",
    path: "/api/avatars/00000000-0000-4000-8000-000000000000.png",
    expect: everyone(status(404)),
  },
  {
    route: "/api/admin/invitations",
    method: "POST",
    path: "/api/admin/invitations",
    expect: { "signed-out": status(401), fellow: status(403), partner: status(403), staff: status(422) },
  },
  {
    route: "/api/admin/invitations/[id]/revoke",
    method: "POST",
    path: "/api/admin/invitations/gate-nobody/revoke",
    expect: { "signed-out": status(401), fellow: status(403), partner: status(403), staff: status(404) },
  },
  {
    route: "/api/admin/invitations/[id]/grant",
    method: "POST",
    path: "/api/admin/invitations/gate-nobody/grant",
    expect: { "signed-out": status(401), fellow: status(403), partner: status(403), staff: status(422) },
  },
  {
    route: "/api/admin/invitations/import",
    method: "POST",
    path: "/api/admin/invitations/import",
    expect: { "signed-out": status(401), fellow: status(403), partner: status(403), staff: status(422) },
  },
  {
    route: "/api/me/standup",
    method: "PUT",
    path: "/api/me/standup",
    expect: { "signed-out": status(401), fellow: status(422), partner: status(422), staff: status(422) },
  },
  // The gate has no GitHub app, so Publish is off.
  ...["PUT", "POST"].map((method) => ({ route: "/api/me/brainstorm/publish", method, path: "/api/me/brainstorm/publish", expect: { "signed-out": status(401), fellow: status(404), partner: status(404), staff: status(404) } })),
  { route: "/api/me/team-work", method: "PUT", path: "/api/me/team-work", expect: { "signed-out": status(401), fellow: status(404), partner: status(404), staff: status(404) } },
  ...["PUT", "POST"].map((method) => ({ route: "/api/me/team-issues", method, path: "/api/me/team-issues", expect: { "signed-out": status(401), fellow: status(404), partner: status(404), staff: status(404) } })),
  { route: "/api/me/team-issues/take", method: "POST", path: "/api/me/team-issues/take", expect: { "signed-out": status(401), fellow: status(404), partner: status(404), staff: status(404) } },
  ...["PUT", "POST"].map((method) => ({ route: "/api/me/team-work/publish", method, path: "/api/me/team-work/publish", expect: { "signed-out": status(401), fellow: status(404), partner: status(404), staff: status(404) } })),
  ...["GET", "PUT", "POST"].map((method) => ({ route: "/api/me/brainstorm", method, path: "/api/me/brainstorm", expect: { "signed-out": status(401), fellow: status(422), partner: status(422), staff: status(422) } })),
  ...["PUT", "PATCH", "POST"].map((method) => ({ route: "/api/me/team-sprint", method, path: "/api/me/team-sprint", expect: { "signed-out": status(401), fellow: status(422), partner: status(422), staff: status(422) } })),
  {
    // The gate sends no body, so no sprint opens again.
    route: "/api/admin/teams/reopen-sprint",
    method: "POST",
    path: "/api/admin/teams/reopen-sprint",
    expect: { "signed-out": status(401), fellow: status(403), partner: status(403), staff: status(422) },
  },
  {
    route: "/api/me/team-roles",
    method: "PUT",
    path: "/api/me/team-roles",
    expect: { "signed-out": status(401), fellow: status(422), partner: status(422), staff: status(422) },
  },
  {
    route: "/api/me/badges",
    method: "PUT",
    path: "/api/me/badges",
    expect: { "signed-out": status(401), fellow: status(422), partner: status(422), staff: status(422) },
  },
  {
    route: "/api/me/keys",
    method: "POST",
    path: "/api/me/keys",
    expect: { "signed-out": status(401), fellow: status(422), partner: status(422), staff: status(422) },
  },
  {
    route: "/api/me/keys/off",
    method: "POST",
    path: "/api/me/keys/off",
    expect: { "signed-out": status(401), fellow: status(422), partner: status(422), staff: status(422) },
  },
  {
    route: "/api/admin/people/roles",
    method: "POST",
    path: "/api/admin/people/roles",
    expect: { "signed-out": status(401), fellow: status(403), partner: status(403), staff: status(422) },
  },
  {
    route: "/api/admin/people/teaching",
    method: "POST",
    path: "/api/admin/people/teaching",
    expect: { "signed-out": status(401), fellow: status(403), partner: status(403), staff: status(422) },
  },
  {
    route: "/api/admin/people/staff-access",
    method: "POST",
    path: "/api/admin/people/staff-access",
    expect: { "signed-out": status(401), fellow: status(403), partner: status(403), staff: status(422) },
  },
  {
    // The gate sends no body, so nobody changes.
    route: "/api/admin/people/batch",
    method: "POST",
    path: "/api/admin/people/batch",
    expect: { "signed-out": status(401), fellow: status(403), partner: status(403), staff: status(422) },
  },
  {
    // The gate sends no body, so nobody's account is removed.
    route: "/api/admin/people/remove",
    method: "POST",
    path: "/api/admin/people/remove",
    expect: { "signed-out": status(401), fellow: status(403), partner: status(403), staff: status(422) },
  },
  {
    // The gate sends no body, so nobody's app is reset.
    route: "/api/admin/people/authenticator",
    method: "POST",
    path: "/api/admin/people/authenticator",
    expect: { "signed-out": status(401), fellow: status(403), partner: status(403), staff: status(422) },
  },
  {
    // The gate sends no body, so nobody leaves staff.
    route: "/api/admin/people/take-off-staff",
    method: "POST",
    path: "/api/admin/people/take-off-staff",
    expect: { "signed-out": status(401), fellow: status(403), partner: status(403), staff: status(422) },
  },
  // The gate sends no body, so no flag changes and no test starts.
  ...[["/api/admin/flags", "PUT"], ["/api/admin/flags/tests", "POST"], ["/api/admin/flags/tests", "PUT"]].map(([route, method]) => ({
    route,
    method,
    path: route,
    expect: { "signed-out": status(401), fellow: status(422), partner: status(403), staff: status(422) },
  })),
  // The gate sends no body, so no cohort changes.
  {
    route: "/api/admin/cohorts",
    method: "POST",
    path: "/api/admin/cohorts",
    expect: { "signed-out": status(401), fellow: status(403), partner: status(403), staff: status(422) },
  },
  {
    route: "/api/admin/cohorts/drop",
    method: "POST",
    path: "/api/admin/cohorts/drop",
    expect: { "signed-out": status(401), fellow: status(403), partner: status(403), staff: status(422) },
  },
  {
    route: "/api/admin/cohorts/members",
    method: "POST",
    path: "/api/admin/cohorts/members",
    expect: { "signed-out": status(401), fellow: status(403), partner: status(403), staff: status(422) },
  },
  {
    route: "/api/admin/cohorts/track",
    method: "POST",
    path: "/api/admin/cohorts/track",
    expect: { "signed-out": status(401), fellow: status(403), partner: status(403), staff: status(422) },
  },
  {
    route: "/api/admin/cohorts/partners",
    method: "POST",
    path: "/api/admin/cohorts/partners",
    expect: { "signed-out": status(401), fellow: status(403), partner: status(403), staff: status(422) },
  },
  {
    route: "/api/admin/cohorts/finish",
    method: "POST",
    path: "/api/admin/cohorts/finish",
    expect: { "signed-out": status(401), fellow: status(403), partner: status(403), staff: status(422) },
  },
  // The gate sends no body, so no team changes.
  {
    route: "/api/admin/teams",
    method: "POST",
    path: "/api/admin/teams",
    expect: { "signed-out": status(401), fellow: status(403), partner: status(403), staff: status(422) },
  },
  {
    route: "/api/admin/teams/members",
    method: "POST",
    path: "/api/admin/teams/members",
    expect: { "signed-out": status(401), fellow: status(403), partner: status(403), staff: status(422) },
  },
  {
    route: "/api/admin/teams/draft",
    method: "POST",
    path: "/api/admin/teams/draft",
    expect: { "signed-out": status(401), fellow: status(403), partner: status(403), staff: status(422) },
  },
  {
    route: "/api/admin/teams/sizes",
    method: "POST",
    path: "/api/admin/teams/sizes",
    expect: { "signed-out": status(401), fellow: status(403), partner: status(403), staff: status(422) },
  },
  {
    route: "/api/admin/teams/shared",
    method: "POST",
    path: "/api/admin/teams/shared",
    expect: { "signed-out": status(401), fellow: status(403), partner: status(403), staff: status(422) },
  },
  {
    route: "/api/admin/teams/models",
    method: "POST",
    path: "/api/admin/teams/models",
    expect: { "signed-out": status(401), fellow: status(403), partner: status(403), staff: status(422) },
  },
  {
    route: "/api/admin/badges",
    method: "POST",
    path: "/api/admin/badges",
    expect: { "signed-out": status(401), fellow: status(403), partner: status(403), staff: status(422) },
  },
  {
    route: "/api/admin/badges/roles",
    method: "POST",
    path: "/api/admin/badges/roles",
    expect: { "signed-out": status(401), fellow: status(403), partner: status(403), staff: status(422) },
  },
  {
    route: "/api/admin/promotion-notes",
    method: "POST",
    path: "/api/admin/promotion-notes",
    expect: { "signed-out": status(401), fellow: status(403), partner: status(403), staff: status(422) },
  },
  {
    route: "/api/admin/homework-excuses",
    method: "POST",
    path: "/api/admin/homework-excuses",
    expect: { "signed-out": status(401), fellow: status(403), partner: status(403), staff: status(422) },
  },
  {
    route: "/api/admin/evidence",
    method: "POST",
    path: "/api/admin/evidence",
    expect: { "signed-out": status(401), fellow: status(403), partner: status(403), staff: status(422) },
  },
  {
    route: "/api/admin/router-keys",
    method: "POST",
    path: "/api/admin/router-keys",
    expect: { "signed-out": status(401), fellow: status(403), partner: status(403), staff: status(422) },
  },
  {
    // The gate sends no body, so no limit changes.
    route: "/api/admin/router-limits",
    method: "PUT",
    path: "/api/admin/router-limits",
    expect: { "signed-out": status(401), fellow: status(403), partner: status(403), staff: status(422) },
  },
  ...[["/api/partner/backends", "PUT"], ["/api/partner/backends", "DELETE"], ["/api/partner/backends/key", "POST"]].map(([route, method]) => ({ route, method, path: route, expect: { "signed-out": status(401), fellow: status(403), partner: status(422), staff: status(403) } })),
  { route: "/api/me/keys/partner", method: "POST", path: "/api/me/keys/partner", expect: { "signed-out": status(401), fellow: status(422), partner: status(422), staff: status(422) } },
  { route: "/api/admin/partner-backends", method: "PUT", path: "/api/admin/partner-backends", expect: { "signed-out": status(401), fellow: status(403), partner: status(403), staff: status(422) } },
  { route: "/api/admin/partner-backends/lost", method: "POST", path: "/api/admin/partner-backends/lost", expect: { "signed-out": status(401), fellow: status(403), partner: status(403), staff: skip("turns off keys, and what it says goes by the keys in the database. Its tests are in practice-partner-keys.test.mjs") } },
  {
    // The gate sends no body, so no limit changes. Staff can't set an owner's limit either.
    route: "/api/partner/limit",
    method: "PUT",
    path: "/api/partner/limit",
    expect: { "signed-out": status(401), fellow: status(403), partner: status(422), staff: status(403) },
  },
  {
    // The gate sends no body, so no account changes.
    route: "/api/admin/router-backends",
    method: "PUT",
    path: "/api/admin/router-backends",
    expect: { "signed-out": status(401), fellow: status(403), partner: status(403), staff: status(422) },
  },
  {
    // The gate sends no body, so no voice changes.
    route: "/api/admin/router-voices",
    method: "PUT",
    path: "/api/admin/router-voices",
    expect: { "signed-out": status(401), fellow: status(403), partner: status(403), staff: status(422) },
  },
  {
    route: "/api/admin/staff-failover",
    method: "PUT",
    path: "/api/admin/staff-failover",
    expect: { "signed-out": status(401), fellow: status(403), partner: status(403), staff: status(422) },
  },
  {
    route: "/api/admin/backend-owners",
    method: "PUT",
    path: "/api/admin/backend-owners",
    expect: { "signed-out": status(401), fellow: status(403), partner: status(403), staff: status(422) },
  },
  {
    // The gate sends no body, so no key's limits change.
    route: "/api/admin/router-keys/limits",
    method: "PUT",
    path: "/api/admin/router-keys/limits",
    expect: { "signed-out": status(401), fellow: status(403), partner: status(403), staff: status(422) },
  },
  {
    // The gate sends no body, so no key's limit changes.
    route: "/api/admin/router-keys/prompt-limit",
    method: "PUT",
    path: "/api/admin/router-keys/prompt-limit",
    expect: { "signed-out": status(401), fellow: status(403), partner: status(403), staff: status(422) },
  },
  {
    // The gate sends no body, so no key is stopped.
    route: "/api/admin/router-keys/state",
    method: "POST",
    path: "/api/admin/router-keys/state",
    expect: { "signed-out": status(401), fellow: status(403), partner: status(403), staff: status(422) },
  },
  {
    // The gate sends no body, so no key is made.
    route: "/api/admin/router-keys/create",
    method: "POST",
    path: "/api/admin/router-keys/create",
    expect: { "signed-out": status(401), fellow: status(403), partner: status(403), staff: status(422) },
  },
  {
    // The gate sends no body, so nobody is emailed.
    route: "/api/admin/invitations/email",
    method: "POST",
    path: "/api/admin/invitations/email",
    expect: { "signed-out": status(401), fellow: status(403), partner: status(403), staff: status(422) },
  },
  {
    // With no link in the body, it goes to the sign-in page.
    route: "/api/invite",
    method: "POST",
    path: "/api/invite",
    expect: everyone(status(303)),
  },
  // Off when GITHUB_APP_WEBHOOK_SECRET isn't set, as here. The route's own tests cover the rest.
  { route: "/api/github/webhook", method: "POST", path: "/api/github/webhook", expect: everyone(status(404)) },
  {
    // Off when HOMEWORK_IMPORT_TOKEN isn't set, as here. The route's own tests cover the rest.
    route: "/api/admin/homework/import",
    method: "POST",
    path: "/api/admin/homework/import",
    expect: everyone(status(404)),
  },
  {
    // The gate sends no body, and only a fellow gets far enough for that to matter.
    route: "/api/homework/items/[id]/draft",
    method: "PUT",
    path: "/api/homework/items/gate-nothing/draft",
    expect: { "signed-out": status(401), fellow: status(400), partner: status(404), staff: status(404) },
  },
  {
    route: "/api/homework/items/[id]/hints",
    method: "POST",
    path: "/api/homework/items/gate-nothing/hints",
    expect: { "signed-out": status(401), fellow: status(422), partner: status(404), staff: status(404) },
  },
  {
    route: "/api/homework/items/[id]/chat",
    method: "POST",
    path: "/api/homework/items/gate-nothing/chat",
    expect: { "signed-out": status(401), fellow: status(400), partner: status(404), staff: status(404) },
  },
  {
    route: "/api/homework/items/[id]/submit",
    method: "POST",
    path: "/api/homework/items/gate-nothing/submit",
    expect: { "signed-out": status(401), fellow: status(422), partner: status(404), staff: status(404) },
  },
  {
    route: "/api/homework/items/[id]/claim",
    method: "POST",
    path: "/api/homework/items/gate-nothing/claim",
    expect: { "signed-out": status(401), fellow: status(422), partner: status(404), staff: status(404) },
  },
  {
    route: "/api/homework/items/[id]/pitch",
    method: "POST",
    path: "/api/homework/items/gate-nothing/pitch",
    expect: { "signed-out": status(401), fellow: status(422), partner: status(404), staff: status(404) },
  },
  {
    route: "/api/homework/items/[id]/tour",
    method: "POST",
    path: "/api/homework/items/gate-nothing/tour",
    expect: { "signed-out": status(401), fellow: status(422), partner: status(404), staff: status(404) },
  },
  {
    route: "/api/homework/items/[id]/vote",
    method: "POST",
    path: "/api/homework/items/gate-nothing/vote",
    expect: { "signed-out": status(401), fellow: status(422), partner: status(404), staff: status(404) },
  },
  {
    route: "/api/homework/items/[id]/data/[name]",
    method: "GET",
    path: "/api/homework/items/gate-nothing/data/plants.csv",
    expect: { "signed-out": status(401), fellow: status(404), partner: status(404), staff: status(404) },
  },
  {
    route: "/api/homework/items/[id]/starter",
    method: "GET",
    path: "/api/homework/items/gate-nothing/starter",
    expect: { "signed-out": status(401), fellow: status(404), partner: status(404), staff: status(404) },
  },
  {
    route: "/api/homework/items/[id]/excuse",
    method: "POST",
    path: "/api/homework/items/gate-nothing/excuse",
    expect: { "signed-out": status(401), fellow: status(422), partner: status(404), staff: status(404) },
  },
  {
    route: "/api/homework/items/[id]/log",
    method: "POST",
    path: "/api/homework/items/gate-nothing/log",
    expect: { "signed-out": status(401), fellow: status(400), partner: status(404), staff: status(404) },
  },
  {
    route: "/api/homework/items/[id]/drawing",
    method: "POST",
    path: "/api/homework/items/gate-nothing/drawing",
    expect: { "signed-out": status(401), fellow: status(400), partner: status(404), staff: status(404) },
  },
  {
    // The gate sends no body, and only someone who looks after a section gets far enough for that to matter.
    route: "/api/homework/excuses/[id]",
    method: "POST",
    path: "/api/homework/excuses/gate-nothing",
    expect: { "signed-out": status(401), fellow: status(404), partner: status(404), staff: status(422) },
  },
  {
    route: "/api/teaching/attendance/[id]",
    method: "GET",
    path: "/api/teaching/attendance/gate-nothing",
    expect: { "signed-out": status(401), fellow: status(404), partner: status(404), staff: status(404) },
  },
  {
    route: "/api/teaching/attendance/[id]",
    method: "POST",
    path: "/api/teaching/attendance/gate-nothing",
    expect: { "signed-out": status(401), fellow: status(404), partner: status(404), staff: status(422) },
  },
  {
    route: "/api/teaching/attendance/rules",
    method: "POST",
    path: "/api/teaching/attendance/rules",
    expect: { "signed-out": status(401), fellow: status(404), partner: status(404), staff: status(422) },
  },
  ...["PUT", "PATCH", "DELETE"].map((method) => ({
    route: "/api/teaching/team-notes",
    method,
    path: "/api/teaching/team-notes",
    expect: { "signed-out": status(401), fellow: status(404), partner: status(404), staff: status(422) },
  })),
  {
    route: "/api/teaching/projects/[id]",
    method: "POST",
    path: "/api/teaching/projects/gate-nothing",
    expect: { "signed-out": status(401), fellow: status(404), partner: status(404), staff: status(422) },
  },
  {
    route: "/api/me/attendance/[id]",
    method: "POST",
    path: "/api/me/attendance/gate-nothing",
    expect: { "signed-out": status(401), fellow: status(422), partner: status(404), staff: status(404) },
  },
  {
    route: "/api/homework/submissions/[id]/share",
    method: "POST",
    path: "/api/homework/submissions/gate-nothing/share",
    expect: { "signed-out": status(401), fellow: status(404), partner: status(404), staff: status(422) },
  },
  {
    route: "/api/homework/submissions/[id]/feedback",
    method: "POST",
    path: "/api/homework/submissions/gate-nothing/feedback",
    expect: { "signed-out": status(401), fellow: status(404), partner: status(404), staff: status(422) },
  },
  {
    // The same here. A body with a semester would ask GitHub, and only where that's set up.
    route: "/api/admin/homework/resync",
    method: "POST",
    path: "/api/admin/homework/resync",
    expect: { "signed-out": status(401), fellow: status(404), partner: status(404), staff: status(422) },
  },
  {
    // The gate sends no body, so whoever looks after a section gets as far as the check of it.
    route: "/api/admin/homework/dates",
    method: "PUT",
    path: "/api/admin/homework/dates",
    expect: { "signed-out": status(401), fellow: status(404), partner: status(404), staff: status(422) },
  },
  {
    route: "/api/admin/homework/versions/[id]/publish",
    method: "POST",
    path: "/api/admin/homework/versions/gate-nothing/publish",
    expect: { "signed-out": status(401), fellow: status(404), partner: status(404), staff: status(404) },
  },
  {
    route: "/api/admin/homework/quizzes/[id]/close",
    method: "POST",
    path: "/api/admin/homework/quizzes/gate-nothing/close",
    expect: { "signed-out": status(401), fellow: status(404), partner: status(404), staff: status(404) },
  },
  { route: "/api/me/authenticator", method: "POST", path: "/api/me/authenticator", expect: { ...everyone(status(403)), "signed-out": status(401) } },
  {
    route: "/api/me/profile",
    method: "PUT",
    path: "/api/me/profile",
    expect: { "signed-out": status(401), fellow: status(422), partner: status(422), staff: status(422) },
  },
  {
    route: "/api/me/avatar",
    method: "POST",
    path: "/api/me/avatar",
    expect: { "signed-out": status(401), fellow: status(400), partner: status(400), staff: status(400) },
  },
  {
    route: "/api/me/avatar",
    method: "DELETE",
    path: "/api/me/avatar",
    expect: {
      "signed-out": status(401),
      fellow: skip("would clear the seeded account's picture; the avatar tests cover this route"),
      partner: skip("would clear the seeded account's picture; the avatar tests cover this route"),
      staff: skip("would clear the seeded account's picture; the avatar tests cover this route"),
    },
  },
];
