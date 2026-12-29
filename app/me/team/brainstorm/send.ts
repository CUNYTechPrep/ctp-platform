import type { Asked, Reply } from "@/lib/brainstorm/shapes";

/** Asks the AI, with the session it's from. A string says why there's no answer. */
export async function askAi(body: Asked): Promise<Reply | string> {
  try {
    const response = await fetch("/api/me/brainstorm", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(body) });
    const answer = (await response.json().catch(() => null)) as Reply | { message?: string } | null;
    if (response.ok && answer && "ai" in answer) return answer;
    return (answer && "message" in answer && answer.message) || "That didn't work. Try again in a moment.";
  } catch {
    return "We couldn't reach the platform. Check your connection and try again.";
  }
}
