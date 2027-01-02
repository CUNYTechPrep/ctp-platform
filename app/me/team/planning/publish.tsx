import { Publish as PublishList } from "@/components/team-plan/publish";
import type { BoardPage } from "@/lib/brainstorm/shapes";

import { askForList, publish } from "./send";

/** What would go to GitHub from the whole board, and the button that puts it there. */
export const Publish = ({ page, pending, onPress, onDone }: { page: Pick<BoardPage, "teamId" | "sprint" | "publishing" | "stamp">; pending: boolean; onPress: () => void; onDone: () => void }) => <PublishList publishing={page.publishing} pending={pending} of={page.stamp} ask={(byItself) => askForList(page, byItself)} send={publish} onPress={onPress} onDone={onDone} />;
