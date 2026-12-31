import type { Step } from "@/lib/brainstorm/board";
import type { AskedBoard, BoardAnswer, BoardPage } from "@/lib/brainstorm/shapes";

const PATH = "/api/me/brainstorm";
type Which = Pick<BoardPage, "teamId" | "sprint">;

/** A string says why it didn't work. */
async function talk(path: string, init: RequestInit): Promise<BoardAnswer | string> {
  try {
    const response = await fetch(path, { ...init, headers: { "Content-Type": "application/json", Accept: "application/json" } });
    const answer = (await response.json().catch(() => null)) as BoardAnswer | { message?: string } | null;
    if (response.ok && answer && "is" in answer) return answer;
    return (answer && "message" in answer && answer.message) || "That didn't work. Try again in a moment.";
  } catch {
    return "We couldn't reach the platform. Check your connection and try again.";
  }
}
export const sendStep = ({ teamId, sprint }: Which, step: Step) => talk(PATH, { method: "PUT", body: JSON.stringify({ teamId, sprint, step }) });
export const askAi = (asked: AskedBoard) => talk(PATH, { method: "POST", body: JSON.stringify(asked) });
export const look = ({ teamId, sprint, stamp }: Which & { stamp: string }) => talk(`${PATH}?${new URLSearchParams({ team: teamId, sprint: String(sprint), stamp })}`, { method: "GET" });
