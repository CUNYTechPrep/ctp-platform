// What each level of the Fellow Engineer ladder looks like in each of its four parts. This is the one copy of the text: the advancement pages, the
// weekly entry and the help page all show it. It decides what a level means, so a change goes through a PR. Pure.

import type { Dimension } from "../homework/entry";
import type { TrackName } from "../permissions";
import { LEVELS, type Level } from "./badges";

export const LADDER: Record<Level, Record<Dimension, string>> = {
  1: {
    agents: "You try things with the agent and ask why its code works",
    execution: "You get a first version working and use feedback to finish it",
    ownership: "You follow step by step direction and speak up when you're blocked",
    collaboration: "You're responsive to requests",
  },
  2: {
    agents: "You use the agent on scoped tasks and read what it writes before you keep it",
    execution: "What you ship meets every requirement in the issue, or passes every test",
    ownership: "You start from a clear spec and ask good questions when you're stuck",
    collaboration: "You share your status and review the PRs you're assigned",
  },
  3: {
    agents: "You give clear specs and context, then check the result",
    execution: "You plan your approach and catch the edge cases before you build",
    ownership: "You break down vague requirements and deliver what you said you would",
    collaboration: "Your reviews catch real bugs, and you write decisions down",
  },
  4: {
    agents: "You shape how the team works with agents",
    execution: "You raise the bar for what done means on your team",
    ownership: "You bring new work to the team, then help break it down and divide it up",
    collaboration: "You mentor, and people come to you for input",
  },
};

/** Data science doesn't use this ladder. */
export const usesLadder = (track: TrackName | null | undefined) => track === "WEB_DEV";

/** Someone's level and the one after it. The last level stands alone. */
export const nowAndNext = (level: Level): { level: Level; is: "now" | "next" }[] => LEVELS.filter((one) => one === level || one === level + 1).map((one) => ({ level: one, is: one === level ? "now" : "next" }));
