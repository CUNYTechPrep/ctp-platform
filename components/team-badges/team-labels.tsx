import { Fragment } from "react";

/** What makes an issue the team's, in a repo that it shares with others. */
export const TeamLabels = ({ labels }: { labels: readonly string[] }) => (
  <>
    {labels.length === 1 ? "your team's label" : "one of your team's labels"} {labels.map((label, at) => <Fragment key={label}>{at > 0 && ", "}<code className="font-mono text-sm">{label}</code></Fragment>)}
  </>
);
