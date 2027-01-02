/** The pages under Sprint, in the order of their row of links. */
export const SPRINT_PAGES = [
  { id: "sprint", path: "/me/sprint", title: "This sprint" },
  { id: "planning", path: "/me/sprint/planning", title: "Planning" },
  { id: "standup", path: "/me/sprint/standup", title: "Standup" },
  { id: "teams", path: "/me/sprint/teams", title: "Every team" },
] as const;
