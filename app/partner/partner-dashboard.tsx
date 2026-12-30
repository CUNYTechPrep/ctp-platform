import { TriangleAlert } from "lucide-react";
import Link from "next/link";

import { PeopleList } from "@/components/ctp/people-list";
import { ProjectLinks } from "@/components/ctp/project-links";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { MonthSoFar } from "@/lib/ai/account-usage";
import { inTokens, STATUS_WORDS } from "@/lib/ai/brought";
import { dollars } from "@/lib/ai/code-use";
import type { PartnerPage, PartnerParts } from "@/lib/ai/partner-account";
import type { PartnerBackend, PartnerModelsPage } from "@/lib/ai/partner-models";
import type { PartnerTeam } from "@/lib/teams/service";

import { inAndOut } from "./history/month-list";
import { OwnerLimitForm } from "./owner-limit-form";
import { dayInWords, MODELS, partnerHref, PickAccount, Section } from "./partner-frame";

const Tile = ({ label, value, more }: { label: string; value: string; more?: string }) => (
  <div className="rounded-lg border border-border p-4">
    <dt className="text-sm text-muted-foreground">{label}</dt>
    <dd className="font-heading text-2xl font-semibold tabular-nums">{value}</dd>
    {more && <dd className="text-sm text-muted-foreground">{more}</dd>}
  </div>
);

function usedInTokens(used: MonthSoFar): string {
  if (used.state !== "ok") return "Try again in a minute";
  const { tokensIn, tokensOut } = used;
  return tokensIn === null || tokensOut === null ? "Tokens aren't available for this month" : inAndOut({ tokensIn, tokensOut });
}

type Account = { id: string; name: string } & PartnerParts["dashboard"];

const ThisMonth = ({ account: { id, name, used, newThisMonth, ctpLimit, ownLimit, holds, tooLow } }: { account: Account }) => (
  <Section id="account" title={`${name}, this month`} body="What everyone on the account used together. The dollars are worked out from the tokens, so your provider's bill can be a little different. Months start on the 1st, at midnight UTC.">
    <dl className="grid gap-4 sm:grid-cols-3">
      <Tile label="Used this month" value={used.state === "ok" ? dollars(used.usd) : "Not available"} more={usedInTokens(used)} />
      <Tile label="Your limit" value={ownLimit === null ? "None" : dollars(ownLimit)} more={ownLimit !== null && ownLimit === holds && ctpLimit !== null ? "This one holds" : undefined} />
      <Tile label="CTP's limit" value={ctpLimit === null ? "None" : dollars(ctpLimit)} more={ctpLimit !== null && ctpLimit === holds && ownLimit !== null && ownLimit !== holds ? "This one holds" : undefined} />
    </dl>
    {newThisMonth && <p className="text-sm">This account became yours this month. What was used on it before that counts too.</p>}
    {tooLow && holds !== null && (
      <p className="flex items-start gap-2 text-sm font-medium">
        <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        <span>The limits of the fellows&apos; keys add up to more than this account has. Spending stops at {dollars(holds)} a month. Contact CTP to adjust the limits of the keys.</span>
      </p>
    )}
    <div className="mt-2 grid gap-3">
      <div>
        <h3 id="own-limit" className="font-semibold">Change your monthly limit</h3>
        <p className="max-w-prose text-muted-foreground">Everything on this account stops when it&apos;s reached, until the 1st. 0 stops everything now. The lower one of your limit and CTP&apos;s holds.</p>
      </div>
      <OwnerLimitForm account={id} limit={ownLimit} ctpLimit={ctpLimit} />
    </div>
    <p><Link href={partnerHref("history", id)} className="text-link underline underline-offset-4">Past months, and what was changed</Link></p>
  </Section>
);

/** Names and days, never what one of them uses. */
const Uses = ({ account: { cohorts, fellows, teams, others } }: { account: Account }) => (
  <Section id="uses" title="Who uses your account" body="They know that you can see their name and how much is used. What each of them spends isn't shown here. If someone shouldn't be on it, tell CTP.">
    {fellows.length > 0 ? <Names label="Fellows who use it" of={fellows} /> : <p className="text-muted-foreground">{cohorts.length > 0 ? "No fellow of your cohorts uses it right now." : "You see names once CTP connects you to a cohort."}</p>}
    {teams.length > 0 && (
      <>
        <h3 className="mt-2 font-semibold">Teams, with a key for their hosted project</h3>
        <Names label="Teams that use it" of={teams} />
      </>
    )}
    {cohorts.length > 0 && <p className="text-sm text-muted-foreground">You see the fellows and teams of {new Intl.ListFormat("en", { type: "conjunction" }).format(cohorts)}.</p>}
    {others > 0 && <p className="text-sm text-muted-foreground">{others === 1 ? "One more key is" : `${others} more keys are`} with someone who isn&apos;t a fellow or a team of {cohorts.length === 1 ? "that cohort" : "your cohorts"}, like a TA, or with nobody yet.</p>}
  </Section>
);
const Names = ({ label, of }: { label: string; of: readonly { name: string; since: string | null; cohort?: string }[] }) => (
  <ul aria-label={label} className="max-w-xl divide-y divide-border rounded-lg border border-border">
    {of.map(({ name, since, cohort }, index) => (
      <li key={index} className="flex flex-wrap justify-between gap-x-4 p-3">
        <span className="min-w-0 break-words"><span className="font-medium">{name}</span>{cohort && `, ${cohort}`}</span>
        <span className="text-sm text-muted-foreground">{since ? `Added ${dayInWords(since)}` : "We don't have the date"}</span>
      </li>
    ))}
  </ul>
);

const mostOf = ({ limit, ownerLimit }: PartnerBackend) => (limit === null ? ownerLimit : ownerLimit === null ? limit : Math.min(limit, ownerLimit));
const OwnKeys = ({ backends }: { backends: PartnerBackend[] }) => (
  <Section id="own-keys" title="Your own AI keys" body="Tokens that everyone used together this month.">
    <ul aria-labelledby="own-keys" className="max-w-xl divide-y divide-border rounded-lg border border-border">
      {backends.map((backend) => (
        <li key={backend.short} className="flex flex-wrap justify-between gap-x-4 p-3">
          <span className="min-w-0 break-words"><Link href={`${MODELS}/${backend.short}`} className="font-medium text-link underline underline-offset-4">{backend.name}</Link>{backend.status !== "ready" && `, ${STATUS_WORDS[backend.status].name.toLowerCase()}`}</span>
          <span className="text-sm text-muted-foreground">{inTokens(backend.used)}{mostOf(backend) !== null && ` of ${inTokens(mostOf(backend)!)}`}</span>
        </li>
      ))}
    </ul>
  </Section>
);

/** Only what teamsOfPartner() lets out. */
const Teams = ({ teams }: { teams: PartnerTeam[] }) => (
  <Section id="your-teams" title="Your teams" body="What they build, and who's on them now.">
    <ul aria-labelledby="your-teams" className="grid gap-6 md:grid-cols-2">
      {teams.map(({ name, cohort, project, projectUrl, repoUrl, members }) => (
        <li key={`${cohort} ${name}`} className="grid min-w-0">
          <Card>
            <CardHeader>
              <CardTitle><h3 className="break-words">{name}</h3></CardTitle>
              <CardDescription>{cohort}</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-2 text-sm">
              <p className="break-words">{project || "No project yet"}</p>
              <ProjectLinks team={name} projectUrl={projectUrl} repoUrl={repoUrl} />
              {members.length === 0 ? <p>Nobody is on it yet.</p> : <PeopleList label={`On ${name}`} people={members} />}
            </CardContent>
          </Card>
        </li>
      ))}
    </ul>
  </Section>
);

export type PartnerDashboardProps = { page: Exclude<PartnerPage<"dashboard">, { state: "not-theirs" }>; models: PartnerModelsPage; teams: PartnerTeam[] };

/** What an EPL partner has on their dashboard: their account, the keys they brought, their teams, and who uses the account. */
export function PartnerDashboard({ page, models, teams }: PartnerDashboardProps) {
  const backends = models.state === "ok" ? models.backends : [];
  const account = page.state === "ok" ? page.account : null;
  return (
    <>
      {page.state === "ok" && <PickAccount part="dashboard" accounts={page.accounts} picked={page.account.id} />}
      {account && <ThisMonth account={account} />}
      {page.state === "unavailable" && <Section id="account" title="Your AI account"><p>We can&apos;t reach it right now. If you have one, its limits still hold. Try again in a minute.</p></Section>}
      {backends.length > 0 && <OwnKeys backends={backends} />}
      {models.state === "unavailable" && <Section id="own-keys" title="Your own AI keys"><p>We can&apos;t reach them right now. If you connected one, it still works the way you set it. Try again in a minute.</p></Section>}
      {teams.length > 0 ? <Teams teams={teams} /> : <Section id="your-teams" title="Your teams"><p>You don&apos;t have a team yet. It&apos;s here once CTP links you to one.</p></Section>}
      {page.state === "none" && models.state !== "unavailable" && backends.length === 0 && (
        <Section id="account" title="Your AI account">
          <p className="max-w-prose">You don&apos;t have one here yet. To let fellows use your models, connect a key on <Link href={MODELS} className="text-link underline underline-offset-4">Your models</Link>. If you gave CTP a key already, ask them to add you as its owner.</p>
        </Section>
      )}
      {account && <Uses account={account} />}
    </>
  );
}
