export type PlanSearch = Promise<{ by?: string | string[]; week?: string | string[]; sprint?: string | string[] }>;

const numberIn = (value: string | string[] | undefined) => (typeof value === "string" && /^\d{1,2}$/.test(value) ? Number(value) : null);

/** The tab, the week and the sprint in the address. Anything else in it opens the plan by milestone. */
export async function planSearch(searchParams: PlanSearch) {
  const { by, week, sprint } = await searchParams;
  return { tab: by === "weeks" ? ("weeks" as const) : by === "sprint" ? ("sprint" as const) : ("milestones" as const), week: numberIn(week), sprint: numberIn(sprint) };
}
