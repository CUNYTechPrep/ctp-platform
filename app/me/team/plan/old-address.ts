type Search = Promise<{ team?: string | string[]; sprint?: string | string[] }>;

/** Where a page of the plan, or of the board, is now. It keeps the team and the sprint. */
export async function planned(step: "" | "/work" | "/roles" | "/start", searchParams: Search): Promise<string> {
  const { team, sprint } = await searchParams;
  const kept = new URLSearchParams({ ...(typeof sprint === "string" && { sprint }), ...(typeof team === "string" && { team }) });
  return `/me/team/planning${step}${kept.size > 0 ? `?${kept}` : ""}`;
}
