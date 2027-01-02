// The tours: homework that shows someone around (docs/homework.md#tours). Pure. What's done is checked and saved in service.ts.

import type { ProfileVisibility } from "../profiles/visibility";

/** Written like this in problem.md. */
export const TOUR_FILES = { platform: "PLATFORM", team: "TEAM" } as const;
export type TourName = (typeof TOUR_FILES)[keyof typeof TOUR_FILES];

/** In the order of the page. */
export const PLATFORM_STEPS = ["profile", "syllabus", "tests", "hint", "question", "level"] as const;
export const TEAM_STEPS = ["people", "plan", "standup", "brainstorm", "recap"] as const;
export const STEPS = [...PLATFORM_STEPS, ...TEAM_STEPS] as const;
export type StepId = (typeof STEPS)[number];
export const isStep = (id: string): id is StepId => (STEPS as readonly string[]).includes(id);

export type Choice = { id: string; text: string };
type Base = {
  /** What there is to do for this person. A step without a page behind it isn't in here. */
  steps: StepId[];
  done: StepId[];
  /** In words, once every step is done. */
  turnedIn: string | null;
};
export type PlatformPage = Base & {
  tour: "PLATFORM";
  profile: { picture: boolean; visibility: ProfileVisibility };
  /** Which class to find in the syllabus. Null when the section has too few dates to ask about one. */
  classOf: { week: number; choices: Choice[] } | null;
  /** What one of the levels asks for with agents. */
  levels: Choice[];
};
export type TeamPage = Base & {
  tour: "TEAM";
  /** Null while they're on none, and then there are no steps. */
  team: string | null;
  /** That team's id, when it has the Planning board. */
  board?: string;
  /** How many people there are. */
  people: Choice[];
  /** The weeks of the sprint that's on, or of the next one. */
  sprint: { sprint: number; weeks: Choice[] } | null;
  /** Who writes the standup notes. */
  writers: Choice[];
  /** What a lane on the Planning board is. */
  lanes: Choice[];
  /** What comes first on Sprint recap. */
  recap: Choice[];
};
export type TourPage = PlatformPage | TeamPage;

/** Whether nothing is left. What was done before counts, also a step that isn't there anymore. */
export const isDone = (steps: readonly StepId[], done: readonly StepId[]) => steps.length > 0 && steps.every((step) => done.includes(step));
