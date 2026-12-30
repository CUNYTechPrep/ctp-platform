// The tours: homework that shows someone around (docs/homework.md#tours). Pure. What's done is checked and saved in service.ts.

import type { ProfileVisibility } from "../profiles/visibility";

/** Written like this in problem.md. */
export const TOUR_FILES = { platform: "PLATFORM" } as const;
export type TourName = (typeof TOUR_FILES)[keyof typeof TOUR_FILES];

/** In the order of the page. */
export const STEPS = ["profile", "syllabus", "tests", "hint", "question", "level"] as const;
export type StepId = (typeof STEPS)[number];
export const isStep = (id: string): id is StepId => (STEPS as readonly string[]).includes(id);

export type Choice = { id: string; text: string };
export type TourPage = {
  /** What there is to do for this person. A step without a page behind it isn't in here. */
  steps: StepId[];
  done: StepId[];
  /** In words, once every step is done. */
  turnedIn: string | null;
  profile: { picture: boolean; visibility: ProfileVisibility };
  /** Which class to find in the syllabus. Null when the section has too few dates to ask about one. */
  classOf: { week: number; choices: Choice[] } | null;
  /** What one of the levels asks for with agents. */
  levels: Choice[];
};

/** Whether nothing is left. What was done before counts, also a step that isn't there anymore. */
export const isDone = (steps: readonly StepId[], done: readonly StepId[]) => steps.length > 0 && steps.every((step) => done.includes(step));
