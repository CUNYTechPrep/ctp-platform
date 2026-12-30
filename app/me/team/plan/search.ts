export type PlanSearch = Promise<{ by?: string | string[]; week?: string | string[] }>;

/** The tab and the week in the address. Anything else in it opens the plan by milestone. */
export async function planSearch(searchParams: PlanSearch) {
  const { by, week } = await searchParams;
  return { tab: by === "weeks" ? ("weeks" as const) : ("milestones" as const), week: typeof week === "string" && /^\d{1,2}$/.test(week) ? Number(week) : null };
}
