// Work that a team gives to the instructor of its class, who codes it live in class (docs/brainstorm.md). On GitHub it's only a label: nobody gets
// assigned, and nothing else says it. It counts for no points, no badge and no level. Pure.

/** The label. .github/labels.json has the same one for this repo. */
export const LIVE = "live coding";
export const isLive = (labels: readonly string[]): boolean => labels.some((label) => label.toLowerCase() === LIVE);
/** Stands for the instructor where a board says which teammate has something. Nobody's place on a team has this id. */
export const INSTRUCTOR = "live-coding";
/** What the pages say where a name goes. */
export const LIVE_NAME = "Live coding";
