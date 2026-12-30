import type { PullCheck } from "@/lib/github/pull-checks";

const STATE = { draft: "Still a draft", merged: "Merged", open: "Not merged yet", closed: "Closed without merging" };

function whose({ theirs, reviewed, commented }: Exclude<PullCheck, "unknown">) {
  if (theirs) return "Their own pull request";
  if (reviewed) return "They reviewed this pull request, and someone else opened it";
  if (commented) return "They commented on this pull request, and someone else opened it";
  return "Someone else opened this pull request, and we don't have a review of theirs on it";
}

/** What we know about the pull request in a claim, in one quiet line for whoever reads it. */
export function PullCheckLine({ check }: { check: PullCheck | undefined }) {
  if (!check) return null;
  const said = check === "unknown" ? ["We can't check this pull request. GitHub hasn't told us enough about it"] : [whose(check), STATE[check.state], check.closes === null ? "We can't tell if it closes an issue" : check.closes ? "It says it closes an issue" : "Its text doesn't name an issue it closes", ...(check.isPrivate ? ["Its repo is private, so you may not be able to open it"] : [])];
  return <p className="text-sm text-muted-foreground">{said.join(". ")}.</p>;
}
