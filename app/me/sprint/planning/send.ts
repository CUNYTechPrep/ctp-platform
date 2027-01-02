import { talk } from "@/components/team-plan/talk";
import type { Step } from "@/lib/brainstorm/board";
import type { Published, PublishList } from "@/lib/brainstorm/outgoing";
import type { AskedBoard, BoardAnswer, BoardPage } from "@/lib/brainstorm/shapes";

const PATH = "/api/me/brainstorm";
type Which = Pick<BoardPage, "teamId" | "sprint">;

export const sendStep = ({ teamId, sprint }: Which, step: Step) => talk<BoardAnswer>(PATH, { method: "PUT", body: JSON.stringify({ teamId, sprint, step }) });
export const askAi = (asked: AskedBoard) => talk<BoardAnswer>(PATH, { method: "POST", body: JSON.stringify(asked) });
/** Whether what someone just wrote on a card sounds like they need a person. */
export const checkWords = ({ teamId, sprint }: Which, wrote: string) => askAi({ teamId, sprint, idea: "", wrote });
export const look = ({ teamId, sprint, stamp }: Which & { stamp: string }) => talk<BoardAnswer>(`${PATH}?${new URLSearchParams({ team: teamId, sprint: String(sprint), stamp })}`, { method: "GET" });
export const askForList = ({ teamId, sprint }: Which, byItself: boolean) => talk<PublishList>(`${PATH}/publish`, { method: "POST", body: JSON.stringify({ teamId, sprint, ...(byItself && { byItself }) }) });
/** Can take a minute, because it's one change a second. */
export const publish = (list: string) => talk<Published>(`${PATH}/publish`, { method: "PUT", body: JSON.stringify({ list }) }, "We lost the connection, so we can't say what was published. Some of it can be on GitHub already. Look there before you publish again.");
