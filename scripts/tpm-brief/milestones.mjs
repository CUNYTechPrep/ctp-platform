// Which milestones bring the repo in line with the class calendar. Pure, so it
// is unit tested; scripts/sync-milestones.mjs applies the plan.

import { weekOf } from "./facts.mjs";

/** Module work starts in this week, so nothing can be due earlier. */
export const FIRST_DUE_WEEK = 3;

/**
 * Both sections share a milestone, so it's due on that week's Friday class. The
 * brief goes by each section's own class day.
 * @param {{ week: number, friday: string }[]} classes
 * @param {{ number: number, title: string, due_on: string | null }[]} existing
 */
export function planMilestones(classes, existing) {
  const create = [];
  const update = [];
  const twice = [];
  for (const { week, friday } of classes.filter((entry) => entry.week >= FIRST_DUE_WEEK)) {
    // Noon, so the date reads the same in every US time zone.
    const due_on = `${friday}T12:00:00Z`;
    const [current, another] = existing.filter((milestone) => weekOf(milestone.title) === week);
    // Issues could be on either one, so a person has to pick which stays.
    if (another) twice.push(week);
    else if (!current) create.push({ title: `Week ${week}`, due_on, description: `Planned features due by the Week ${week} class.` });
    else if (current.due_on?.slice(0, 10) !== friday) update.push({ number: current.number, title: current.title, due_on });
  }
  return { create, update, twice };
}
