import { Publish as PublishList } from "@/components/team-plan/publish";
import type { BoardPage } from "@/lib/brainstorm/shapes";

import { askForList, publish } from "./send";

/** Puts the whole board on GitHub. */
export const Publish = ({ page, onPress, onDone }: { page: Pick<BoardPage, "teamId" | "sprint" | "publishing">; onPress: () => void; onDone: () => void }) => <PublishList publishing={page.publishing} ask={() => askForList(page)} send={publish} onPress={onPress} onDone={onDone} />;
