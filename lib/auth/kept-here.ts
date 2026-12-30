// What this browser keeps for people until they sign out: a chat in Brainstorm, and notes about teams that aren't saved. Every button that
// signs someone out asks with this, and then forgets it all. No server code.

import { forgetChats, hasChats } from "../brainstorm/forget-chats";
import { forgetDrafts, hasDrafts } from "../team-notes/forget-drafts";
import { tellSignedOut } from "./signed-out";

/** Asks first when there's something to lose. True when they may go on. These stay when a tab closes, so nothing else asks about them. */
export function mayForget(ask: (question: string) => boolean = (question) => window.confirm(question)): boolean {
  if (hasChats() && !ask("Signing out deletes your Brainstorm chat and drafts in this browser. Sign out anyway?")) return false;
  return !hasDrafts() || ask("You have a note about a team that isn't saved, and signing out deletes it from this browser. Sign out anyway?");
}

export function forgetAll() {
  forgetDrafts();
  forgetChats();
  tellSignedOut();
}
