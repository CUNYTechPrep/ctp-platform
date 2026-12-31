// The questions of the team tour that have the same answer for every team. What's right is only read on the server.

import type { TeamPage } from "./steps";

export const TEAM_QUESTIONS = {
  writers: [
    { id: "each", text: "Each of us writes our own" },
    { id: "ta", text: "Our TA" },
    { id: "tpm", text: "The TPM of the sprint, for all of us" },
    { id: "ai", text: "The AI, from what we did on GitHub" },
  ],
  lanes: [
    { id: "feature", text: "A feature" },
    { id: "person", text: "Someone on the team" },
    { id: "week", text: "A week" },
    { id: "team", text: "Another team" },
  ],
  recap: [
    { id: "badges", text: "The team with the most badges" },
    { id: "fast", text: "The team that finished first" },
    { id: "abc", text: "The first one in the alphabet" },
    { id: "mine", text: "Always my own team" },
  ],
} satisfies Pick<TeamPage, "writers" | "lanes" | "recap">;

export const TEAM_ANSWERS = { standup: "tpm", brainstorm: "person", recap: "abc" } as const;
