import type { Asked } from "@/lib/team-plan/sprints";

export type PlanSearch = Promise<{ week?: string | string[]; sprint?: string | string[]; notes?: string | string[]; section?: string | string[]; from?: string | string[]; by?: string | string[] }>;

const numberIn = (value: string | string[] | undefined) => (typeof value === "string" && /^\d{1,2}$/.test(value) ? Number(value) : null);

/** The sprint and the week in the address. Without them the page opens the sprint that's on. */
export async function planSearch(searchParams: PlanSearch): Promise<Asked> {
  const { week, sprint } = await searchParams;
  return { week: numberIn(week), sprint: numberIn(sprint) };
}
