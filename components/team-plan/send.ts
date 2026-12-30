/** Sends a change from the page. Null when it's saved, or else what to say. */
export async function sendSprint(method: "PUT" | "POST" | "PATCH", body: object, address = "/api/me/team-sprint"): Promise<{ title: string; description: string } | null> {
  try {
    const response = await fetch(address, { method, signal: AbortSignal.timeout(10_000), headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(body) });
    if (response.ok) return null;
    const answer = (await response.json().catch(() => null)) as { message?: string } | null;
    return { title: "Nothing was saved", description: answer?.message ?? "Try again in a moment." };
  } catch {
    return { title: "We couldn't tell if that was saved", description: "Check your connection, then try again." };
  }
}
