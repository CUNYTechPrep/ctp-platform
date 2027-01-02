// What the smoke tests open, as whom, and what has to be there. It's the short
// list: what a class, or the people who run it, can't do without for an evening.
// Every page for everyone is the page-error gate's (scripts/page-gate).

import { PROFILES } from "../page-gate/config.mjs";
import { page, redirect, status } from "../page-gate/expect.mjs";
import { ALL_OF_IT, doHomework } from "./homework.mjs";

/** Made-up people from prisma/seed.ts. The doer is a fellow without work on the problem yet (run.mjs picks one). */
export const PEOPLE = [
  { id: "signed-out", label: "signed out", email: null },
  { id: "fellow", label: "fellow", email: "maya.okafor@example.com" },
  { id: "ta", label: "TA", email: "jonah.weiss@example.com" },
  { id: "instructor", label: "instructor", email: "ines.duarte@example.com" },
  { id: "staff", label: "staff", email: "carlos.benitez@example.com" },
  { id: "partner", label: "EPL partner", email: "tomas.reyes@example.com" },
];

/** The heading of the page, in the real page and not in an error or an empty one. */
const heading = (name) => (tab) => tab.getByRole("heading", { level: 1, name, exact: true }).waitFor();
const seen = (role, name) => (tab) => tab.getByRole(role, { name }).first().waitFor();

/** `sees` waits for something on the page, and fails the check when it doesn't come. */
export const CHECKS = [
  { who: "signed-out", route: "/sign-in", path: "/sign-in", expect: page(), sees: [heading("Sign in"), seen("button", /GitHub/)] },
  { who: "signed-out", route: "/people/[id]", path: `/people/${PROFILES.daniel}`, expect: page(), sees: [heading("Daniel Park")] },
  { who: "signed-out", route: "/homework", path: "/homework", expect: redirect("/sign-in"), sees: [] },

  { who: "fellow", route: "/me", path: "/me", expect: page(), sees: [heading("Your dashboard"), seen("heading", "This week")] },
  { who: "fellow", route: "/homework", path: "/homework", expect: page(), sees: [heading("Homework"), seen("link", /Coat check/)] },
  { who: "fellow", route: "/me/sprint", path: "/me/sprint", expect: page(), sees: [heading("Sprint"), seen("link", "Planning")] },
  { who: "fellow", route: "/class-docs", path: "/class-docs", expect: page(), sees: [heading("Syllabus")] },
  { who: "fellow", route: "/admin/people", path: "/admin/people", expect: status(403), sees: [] },

  { who: "ta", route: "/homework/review", path: "/homework/review", expect: page(), sees: [heading("Who turned in what")] },
  { who: "ta", route: "/homework/review/[id]", path: "/homework/review/{work:maya}", expect: page(), sees: [heading("Maya Okafor"), seen("heading", "Their work")] },
  { who: "ta", route: "/teaching/attendance/[id]", path: "/teaching/attendance/{class:friday 2}", expect: page(), sees: [heading(/^Week 2, /)] },

  { who: "instructor", route: "/class-docs/show", path: "/class-docs/show?week=2", expect: page(), sees: [heading(/^Week 2: /)] },
  { who: "instructor", route: "/teaching/attendance/[id]/wheel", path: "/teaching/attendance/{class:friday 2}/wheel", expect: page(), sees: [heading("Who's next?")] },
  { who: "instructor", route: "/me/teams/work", path: "/me/teams/work", expect: page(), sees: [heading("Teams this week"), seen("heading", "Night Owls")] },

  { who: "staff", route: "/admin/people", path: "/admin/people?q=maya", expect: page(), sees: [heading("People"), seen("link", /Maya Okafor/)] },
  { who: "staff", route: "/admin/invitations", path: "/admin/invitations", expect: page(), sees: [heading("Invite people")] },
  { who: "staff", route: "/admin/homework", path: "/admin/homework", expect: page(), sees: [heading("Publish homework")] },

  { who: "partner", route: "/me", path: "/me", expect: page(), sees: [heading("Your dashboard"), seen("heading", "Your AI account")] },
  // Nobody outside a section learns that homework exists.
  { who: "partner", route: "/homework", path: "/homework", expect: status(404), sees: [] },
];

/** The one that changes something: a fellow writes code, tests it, comes back to it and turns it in. */
export const HOMEWORK = { who: "doer", route: "/homework/week/[week]/[slug]", path: "/homework/week/2/coat-check", slug: "coat-check", expect: page(), sees: [heading("Coat check"), doHomework] };

/** Then the TA opens what was just turned in. The solution is folded on the same page, and a folded part has no role. */
export const readingIt = (name, id) => ({ who: "ta", route: "/homework/review/[id]", path: `/homework/review/${id}`, expect: page(), sees: [heading(name), (tab) => tab.getByRole("region", { name: "TypeScript code" }).filter({ hasText: ALL_OF_IT }).first().waitFor()] });
