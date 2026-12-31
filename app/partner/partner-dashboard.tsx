import Link from "next/link";
import type { ReactNode } from "react";

import { LinkRow, LinkRows } from "@/components/ctp/link-rows";
import { PageCard } from "@/components/ctp/page-card";
import { PeopleList } from "@/components/ctp/people-list";
import { ProjectLinks } from "@/components/ctp/project-links";
import { Button } from "@/components/ui/button";
import { inTokens, STATUS_WORDS } from "@/lib/ai/brought";
import type { PartnerPage, PartnerParts } from "@/lib/ai/partner-account";
import type { PartnerBackend, PartnerModelsPage } from "@/lib/ai/partner-models";
import type { PartnerTeam } from "@/lib/teams/service";
import { cn } from "@/lib/utils";

import { MonthSoFar } from "./month-so-far";
import { limitButton } from "./partner-bar";
import { dayInWords, MODELS, partnerHref, PickAccount } from "./partner-frame";

type Account = { id: string; name: string } & PartnerParts["dashboard"];

const count = (value: number, one: string) => `${value} ${value === 1 ? one : `${one}s`}`;
const About = ({ children }: { children: ReactNode }) => <p className="text-muted-foreground">{children}</p>;

/** The way to their limit is in the bar. Without that bar, it's here. */
const ThisMonth = ({ account, inBar }: { account: Account; inBar: boolean }) => (
  <PageCard id="account" title={inBar ? "This month" : `${account.name}, this month`} main>
    <MonthSoFar month={account} />
    {!inBar && (
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p>At the limit, everything on this account stops until the 1st.</p>
        <Button asChild variant="outline"><Link href={partnerHref("limit", account.id)}>{limitButton(account)}</Link></Button>
      </div>
    )}
    <p><Link href={partnerHref("history", account.id)} className="font-semibold text-link hover:underline hover:underline-offset-4">Past months, and what was changed</Link></p>
  </PageCard>
);

/** Names and days, never what one of them uses. */
const Uses = ({ account: { cohorts, fellows, teams, others } }: { account: Account }) => (
  <PageCard id="uses" title="Who uses your account" end={[fellows.length > 0 && count(fellows.length, "fellow"), teams.length > 0 && count(teams.length, "team")].filter(Boolean).join(", ")}>
    {fellows.length > 0 ? <Names label="Fellows who use it" of={fellows} /> : <p className="text-muted-foreground">{cohorts.length > 0 ? "No fellow of your cohorts uses it right now." : "You see names once CTP connects you to a cohort."}</p>}
    {teams.length > 0 && (
      <>
        <h3 className="font-semibold">Teams, with a key for their hosted project</h3>
        <Names label="Teams that use it" of={teams} />
      </>
    )}
    {cohorts.length > 0 && <p className="text-sm text-muted-foreground">You see the fellows and teams of {new Intl.ListFormat("en", { type: "conjunction" }).format(cohorts)}.</p>}
    {others > 0 && <p className="text-sm text-muted-foreground">{others === 1 ? "One more key is" : `${others} more keys are`} with someone who isn&apos;t a fellow or a team of {cohorts.length === 1 ? "that cohort" : "your cohorts"}, like a TA, or with nobody yet.</p>}
    <About>They know that you can see their name and how much is used. What each of them spends isn&apos;t shown here. If someone shouldn&apos;t be on it, tell CTP.</About>
  </PageCard>
);
const Names = ({ label, of }: { label: string; of: readonly { name: string; since: string | null; cohort?: string }[] }) => (
  <ul aria-label={label} className="divide-y divide-border border-y border-border">
    {of.map(({ name, since, cohort }, index) => (
      <li key={index} className="flex flex-wrap items-baseline justify-between gap-x-4 py-2">
        <span className="min-w-0 break-words"><span className="font-medium">{name}</span>{cohort && `, ${cohort}`}</span>
        <span className="text-sm text-muted-foreground">{since ? `Added ${dayInWords(since)}` : "We don't have the date"}</span>
      </li>
    ))}
  </ul>
);

const mostOf = ({ limit, ownerLimit }: PartnerBackend) => (limit === null ? ownerLimit : ownerLimit === null ? limit : Math.min(limit, ownerLimit));
const OwnKeys = ({ backends }: { backends: PartnerBackend[] }) => (
  <PageCard id="own-keys" title="Your own AI keys" end={count(backends.length, "key")}>
    <LinkRows label="Your own AI keys">
      {backends.map((backend) => {
        const most = mostOf(backend);
        return <LinkRow key={backend.short} href={`${MODELS}/${backend.short}`} title={backend.name} detail={`${STATUS_WORDS[backend.status].name}. ${inTokens(backend.used)}${most === null ? "" : ` of ${inTokens(most)}`} used`} end="Models" />;
      })}
    </LinkRows>
    <About>Tokens that everyone used together this month.</About>
  </PageCard>
);

/** Only what teamsOfPartner() lets out. */
const Teams = ({ teams }: { teams: PartnerTeam[] }) => (
  <PageCard id="your-teams" title="Your teams" end={count(teams.length, "team")}>
    <About>What they build, and who&apos;s on them now.</About>
    <ul aria-labelledby="your-teams" className="divide-y divide-border border-t border-border">
      {teams.map(({ name, cohort, project, projectUrl, repoUrl, members }) => (
        <li key={`${cohort} ${name}`} className="grid min-w-0 gap-1.5 py-4 last:pb-0">
          <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
            <div className="flex min-w-0 flex-wrap items-baseline gap-x-2.5">
              <h3 className="text-lg font-semibold wrap-anywhere">{name}</h3>
              <span className="text-sm text-muted-foreground">{cohort}</span>
            </div>
            <ProjectLinks team={name} projectUrl={projectUrl} repoUrl={repoUrl} />
          </div>
          <p className="wrap-anywhere">{project || "No project yet"}</p>
          {members.length === 0 ? <p className="text-sm text-muted-foreground">Nobody is on it yet.</p> : <PeopleList label={`On ${name}`} people={members} />}
        </li>
      ))}
    </ul>
  </PageCard>
);

export type PartnerDashboardProps = {
  page: Exclude<PartnerPage<"dashboard">, { state: "not-theirs" }>;
  models: PartnerModelsPage;
  teams: PartnerTeam[];
  /** The page has a PartnerBar, so the way to their limit isn't here again. */
  inBar: boolean;
};

/** What an EPL partner has on their dashboard: their account, their teams, who uses the account, and the keys they brought. */
export function PartnerDashboard({ page, models, teams, inBar }: PartnerDashboardProps) {
  const backends = models.state === "ok" ? models.backends : [];
  const account = page.state === "ok" ? page.account : null;
  const beside = account !== null || backends.length > 0 || models.state === "unavailable";
  return (
    <>
      {page.state === "ok" && <PickAccount part="dashboard" accounts={page.accounts} picked={page.account.id} />}
      <div data-wide className={cn("grid gap-4", beside && "xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] xl:items-start")}>
        <div className="grid min-w-0 gap-4">
          {account && <ThisMonth account={account} inBar={inBar} />}
          {page.state === "unavailable" && <PageCard id="account" title="Your AI account"><p>We can&apos;t reach it right now. If you have one, its limits still hold. Try again in a minute.</p></PageCard>}
          {page.state === "none" && models.state !== "unavailable" && backends.length === 0 && (
            <PageCard id="account" title="Your AI account">
              <p className="max-w-prose">You don&apos;t have one here yet. To let fellows use your models, connect a key on <Link href={MODELS} className="text-link underline underline-offset-4">Your models</Link>. If you gave CTP a key already, ask them to add you as its owner.</p>
            </PageCard>
          )}
          {teams.length > 0 ? <Teams teams={teams} /> : <PageCard id="your-teams" title="Your teams"><p>You don&apos;t have a team yet. It&apos;s here once CTP links you to one.</p></PageCard>}
        </div>
        {beside && (
          <div className="grid min-w-0 gap-4">
            {account && <Uses account={account} />}
            {backends.length > 0 && <OwnKeys backends={backends} />}
            {models.state === "unavailable" && <PageCard id="own-keys" title="Your own AI keys"><p>We can&apos;t reach them right now. If you connected one, nothing about it changed. Try again in a minute.</p></PageCard>}
          </div>
        )}
      </div>
    </>
  );
}
