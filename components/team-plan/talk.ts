/** A string says why it didn't work. */
export async function talk<T extends { is: string }>(path: string, init: RequestInit, /** When no answer came that we can read. */ lost?: string): Promise<T | string> {
  try {
    const response = await fetch(path, { ...init, headers: { "Content-Type": "application/json", Accept: "application/json" } });
    const answer = (await response.json().catch(() => null)) as T | { message?: string } | null;
    if (response.ok && answer && "is" in answer) return answer;
    return (answer && "message" in answer && typeof answer.message === "string" && answer.message) || (lost ?? "That didn't work. Try again in a moment.");
  } catch {
    return lost ?? "We couldn't reach the platform. Check your connection and try again.";
  }
}
