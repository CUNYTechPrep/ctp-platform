import { AdvancementCard } from "@/components/advancement/card";
import { HelpIcon } from "@/components/ctp/help-icon";
import { NewIssueForm } from "@/components/team-plan/new-issue";
import type { NewIssuePage } from "@/lib/brainstorm/new-issue";

import { DashboardFrame, type DashboardFrameProps } from "../../../dashboard-frame";

/** One new issue for the Backlog of a team. */
export const NewIssueView = ({ frame, page, back }: { frame: DashboardFrameProps; page: NewIssuePage; /** Where they came from, and go once it's there. */ back: { href: string; text: string; called: string } }) => (
  <DashboardFrame {...frame} back={{ href: back.href, text: back.text }} title="New issue" description={page.team} who="Only you, until you put it on GitHub. Your repo is public, so anyone can read it then.">
    <AdvancementCard id="new-issue" title="What it's about" help={<HelpIcon about="adding an issue" />}>
      <NewIssueForm page={page} back={back} />
    </AdvancementCard>
  </DashboardFrame>
);
