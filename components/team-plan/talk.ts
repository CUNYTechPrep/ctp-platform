/** A string says why it didn't work. */
export async function talk<T extends { is: string }>(path: string, init: RequestInit, /** When no answer came that we can read. */ lost?: string, /** The status of the platform's answer, when there was one. */ heard?: (status: number) => void): Promise<T | string> {
  try {
    const response = await fetch(path, { ...init, headers: { "Content-Type": "application/json", Accept: "application/json" } });
    heard?.(response.status);
    const answer = (await response.json().catch(() => null)) as T | { message?: string } | null;
    if (response.ok && answer && "is" in answer) return answer;
    return (answer && "message" in answer && typeof answer.message === "string" && answer.message) || (lost ?? "That didn't work. Try again in a moment.");
  } catch {
    return lost ?? "We couldn't reach the platform. Check your connection and try again.";
  }
}
/** The page can be asked for again. Offline, signed out or while the platform is down, a new page would take away what's typed in this one. */
export const canRefresh = (status: number) => status > 0 && status !== 401 && status < 500;
