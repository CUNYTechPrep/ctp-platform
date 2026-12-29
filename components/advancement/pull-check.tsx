import type { PullCheck } from "@/lib/github/pull-checks";

const STATE = { draft: "Still a draft", merged: "Merged", open: "Not merged yet", closed: "Closed without merging" };

/** What we know about the pull request in a claim, in one quiet line for whoever reads it. */
export function PullCheckLine({ check }: { check: PullCheck | undefined }) {
  if (!check) return null;
  const said = check === "unknown" ? ["We can't check this pull request. The app isn't on its repo, or wasn't yet"] : [check.theirs ? "Their own pull request" : check.reviewed ? "They reviewed this pull request, and someone else opened it" : "Someone else opened this pull request, and we don't have a review of theirs on it", STATE[check.state], check.closes === null ? "We can't tell if it closes an issue" : check.closes ? "It says it closes an issue" : "Its text doesn't name an issue it closes", ...(check.isPrivate ? ["Its repo is private, so you may not be able to open it"] : [])];
  return <p className="text-sm text-muted-foreground">{said.join(". ")}.</p>;
}
