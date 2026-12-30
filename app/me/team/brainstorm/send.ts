import type { Step } from "@/lib/brainstorm/board";
import type { Published, PublishList } from "@/lib/brainstorm/outgoing";
import type { AskedBoard, BoardAnswer, BoardPage } from "@/lib/brainstorm/shapes";

const PATH = "/api/me/brainstorm";
type Which = Pick<BoardPage, "teamId" | "sprint">;

/** A string says why it didn't work. */
async function talk<T extends { is: string } = BoardAnswer>(path: string, init: RequestInit): Promise<T | string> {
  try {
    const response = await fetch(path, { ...init, headers: { "Content-Type": "application/json", Accept: "application/json" } });
    const answer = (await response.json().catch(() => null)) as T | { message?: string } | null;
    if (response.ok && answer && "is" in answer) return answer;
    return (answer && "message" in answer && typeof answer.message === "string" && answer.message) || "That didn't work. Try again in a moment.";
  } catch {
    return "We couldn't reach the platform. Check your connection and try again.";
  }
}
export const sendStep = ({ teamId, sprint }: Which, step: Step) => talk(PATH, { method: "PUT", body: JSON.stringify({ teamId, sprint, step }) });
export const askAi = (asked: AskedBoard) => talk(PATH, { method: "POST", body: JSON.stringify(asked) });
/** Whether what someone just wrote on a card sounds like they need a person. */
export const checkWords = ({ teamId, sprint }: Which, wrote: string) => askAi({ teamId, sprint, idea: "", wrote });
export const look = ({ teamId, sprint, stamp }: Which & { stamp: string }) => talk(`${PATH}?${new URLSearchParams({ team: teamId, sprint: String(sprint), stamp })}`, { method: "GET" });
export const askForList = ({ teamId, sprint }: Which) => talk<PublishList>(`${PATH}/publish`, { method: "POST", body: JSON.stringify({ teamId, sprint }) });
/** Can take a minute, because it's one change a second. */
export const publish = (list: string) => talk<Published>(`${PATH}/publish`, { method: "PUT", body: JSON.stringify({ list }) });
