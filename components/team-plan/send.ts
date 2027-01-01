/** Sends a change from the page. Null when it's saved, or else what to say. `stale` means that someone changed it meanwhile, or that it can't change anymore. */
export async function sendSprint(method: "PUT" | "POST" | "PATCH", body: object, address = "/api/me/team-sprint", refused = "Nothing was saved"): Promise<{ title: string; description: string; stale?: true } | null> {
  try {
    const response = await fetch(address, { method, signal: AbortSignal.timeout(10_000), headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(body) });
    if (response.ok) return null;
    const answer = (await response.json().catch(() => null)) as { message?: string } | null;
    return { title: refused, description: answer?.message ?? "Try again in a moment.", ...(response.status === 409 && { stale: true }) };
  } catch {
    return { title: "We couldn't tell if that was saved", description: "Check your connection, then try again." };
  }
}
