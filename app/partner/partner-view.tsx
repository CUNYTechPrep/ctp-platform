import { TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";

import { EmptyState } from "@/components/ctp/empty-state";
import { PageHeader } from "@/components/ctp/page-header";
import { FilterLinks } from "@/components/homework/filter-links";
import type { Share } from "@/lib/ai/account-usage";
import { CHANGE_KINDS } from "@/lib/ai/account-changes";
import { dollars } from "@/lib/ai/code-use";
import type { PartnerAccount, PartnerPage } from "@/lib/ai/partner-account";

import { OwnerLimitForm } from "./owner-limit-form";

const MONTH = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "long", year: "numeric" });
const DAY = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", dateStyle: "medium" });
const dayInWords = (day: string) => DAY.format(new Date(`${day}T00:00:00Z`));

const Section = ({ id, title, body, children }: { id: string; title: string; body?: ReactNode; children: ReactNode }) => (
  <section aria-labelledby={id} className="grid min-w-0 gap-3">
    <div>
      <h2 id={id} className="font-heading text-xl font-semibold">{title}</h2>
      {body && <p className="max-w-prose text-muted-foreground">{body}</p>}
    </div>
    {children}
  </section>
);

const Tile = ({ label, value, more }: { label: string; value: string; more?: string }) => (
  <div className="rounded-lg border border-border p-4">
    <dt className="text-sm text-muted-foreground">{label}</dt>
    <dd className="font-heading text-2xl font-semibold tabular-nums">{value}</dd>
    {more && <dd className="text-sm text-muted-foreground">{more}</dd>}
  </div>
);

/** What an EPL partner sees of the account they pay for. It has only what lib/ai/partner-account.ts lets out. */
export function PartnerView({ page }: { page: Exclude<PartnerPage, { state: "not-theirs" }> }) {
  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Your Claude account" description="The account you pay for: about how much of it is used, your limit, and which fellows and teams use it." />
      {page.state === "none" && <EmptyState title="No account yet" body="CTP hasn't connected a Claude account to you. If you gave CTP a key for one, ask them to add you as its owner." />}
      {page.state === "unavailable" && <EmptyState title="Not available right now" body="We can't reach the account right now. Its limits still hold. Try again in a minute." />}
      {page.state === "ok" && <Account {...page} />}
    </div>
  );
}

function shareInWords(share: Share): { value: string; more: string } {
  if (share.state === "few") return { value: "Not yet", more: "There isn't enough use yet to show" };
  if (share.state === "no-limit") return { value: "No limit", more: "There's no monthly limit to compare with" };
  if (share.state === "unavailable") return { value: "Not available", more: "Try again in a minute" };
  const value = share.percent === 0 ? "Under 10%" : share.percent === 100 ? "All of it" : `${share.percent}%`;
  return { value, more: "Of the monthly limit, up to yesterday" };
}

function Account({ account, accounts }: Extract<PartnerPage, { state: "ok" }>) {
  const { id, name, share, months, ctpLimit, ownLimit, holds, tooLow } = account;
  return (
    <>
      {accounts.length > 1 && <FilterLinks label="Account" options={accounts.map((one) => ({ href: `/partner?${new URLSearchParams({ account: one.id })}`, text: one.name, current: one.id === id }))} />}
      <Section id="account" title={name} body="What's used is worked out once a day, in steps of 10%, so a new limit counts from the next day. You see it when at least five fellows used the account this month. Months start on the 1st, at midnight UTC.">
        <dl className="grid gap-4 sm:grid-cols-3">
          <Tile label="Used this month" {...shareInWords(share)} />
          <Tile label="Your limit" value={ownLimit === null ? "None" : dollars(ownLimit)} more={ownLimit !== null && ownLimit === holds && ctpLimit !== null ? "This one holds" : undefined} />
          <Tile label="CTP's limit" value={ctpLimit === null ? "None" : dollars(ctpLimit)} more={ctpLimit !== null && ctpLimit === holds && ownLimit !== null && ownLimit !== holds ? "This one holds" : undefined} />
        </dl>
        {tooLow && holds !== null && (
          <p className="flex items-start gap-2 text-sm font-medium">
            <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            <span>The limits of the fellows&apos; keys add up to more than this account has. Spending stops at {dollars(holds)} a month. Contact CTP to adjust the limits of the keys.</span>
          </p>
        )}
      </Section>
      <Section id="own-limit" title="Your monthly limit" body="Everything on this account stops when it's reached, until the 1st. The lower one of your limit and CTP's holds.">
        <OwnerLimitForm account={id} limit={ownLimit} ctpLimit={ctpLimit} />
      </Section>
      <Section id="months" title="Months before" body="For everyone who used it, also who was removed since. It's an estimate from list prices, so the bill can be a little different.">
        {months === null ? (
          <p className="text-muted-foreground">These numbers aren&apos;t available right now.</p>
        ) : months.length === 0 ? (
          <p className="text-muted-foreground">No full month yet.</p>
        ) : (
          <dl className="max-w-xl divide-y divide-border rounded-lg border border-border">
            {months.map((month) => (
              <div key={month.month} className="flex flex-wrap justify-between gap-x-4 p-3">
                <dt>{MONTH.format(new Date(`${month.month}-01T00:00:00Z`))}</dt>
                <dd className={month.dollars === null ? "text-sm text-muted-foreground" : "font-medium tabular-nums"}>{month.dollars === null ? "Not enough use to show" : `About $${month.dollars.toLocaleString("en-US")}`}</dd>
              </div>
            ))}
          </dl>
        )}
      </Section>
      <Fellows {...account} />
    </>
  );
}

const changesHref = (account: string, changes?: string) => `/partner?${new URLSearchParams({ account, ...(changes ? { changes } : {}) })}#changes`;

function Fellows({ id, cohorts, fellows, teams, others, changes, picked }: Pick<PartnerAccount, "id" | "cohorts" | "fellows" | "teams" | "others" | "changes" | "picked">) {
  return (
    <>
      <Section id="fellows" title="Fellows who use it" body="They know that you can see their name and how much is used. What each of them spends isn't shown here.">
        {fellows.length > 0 ? (
          <ul aria-labelledby="fellows" className="max-w-xl divide-y divide-border rounded-lg border border-border">
            {fellows.map(({ name, since }, index) => (
              <li key={index} className="flex flex-wrap justify-between gap-x-4 p-3">
                <span className="font-medium break-words">{name}</span>
                <span className="text-sm text-muted-foreground">{since ? `Added ${dayInWords(since)}` : "We don't have the date"}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground">{cohorts.length > 0 ? "No fellow of your cohorts uses it right now." : "You see names once CTP connects you to a cohort."}</p>
        )}
        {cohorts.length > 0 && <p className="text-sm text-muted-foreground">You see the fellows and teams of {new Intl.ListFormat("en", { type: "conjunction" }).format(cohorts)}.</p>}
        {others > 0 && <p className="text-sm text-muted-foreground">{others === 1 ? "One more key is" : `${others} more keys are`} with someone who isn&apos;t a fellow or a team of {cohorts.length === 1 ? "that cohort" : "your cohorts"}, like a TA, or with nobody yet.</p>}
      </Section>
      {teams.length > 0 && (
        <Section id="team-keys" title="Teams that use it" body="Their hosted projects use it with a key of the team's own. A team doesn't count as a fellow when we check that enough people used the account.">
          <ul aria-labelledby="team-keys" className="max-w-xl divide-y divide-border rounded-lg border border-border">
            {teams.map(({ name, cohort, since }, index) => (
              <li key={index} className="flex flex-wrap justify-between gap-x-4 p-3">
                <span className="min-w-0 break-words"><span className="font-medium">{name}</span>, {cohort}</span>
                <span className="text-sm text-muted-foreground">{since ? `Added ${dayInWords(since)}` : "We don't have the date"}</span>
              </li>
            ))}
          </ul>
        </Section>
      )}
      <Section id="changes" title="Changes" body="What was changed on this account since it's yours, the newest first.">
        <FilterLinks label="Kind of change" options={[{ href: changesHref(id), text: "All", current: picked === null }, ...Object.entries(CHANGE_KINDS).map(([kind, text]) => ({ href: changesHref(id, kind), text, current: kind === picked }))]} />
        {changes.length > 0 ? (
          <ul aria-labelledby="changes" className="max-w-xl divide-y divide-border rounded-lg border border-border text-sm">
            {changes.map(({ day, text }, index) => (
              <li key={index} className="flex flex-wrap justify-between gap-x-4 p-3">
                <span className="min-w-0 break-words">{text}</span>
                <time dateTime={day} className="text-muted-foreground">{dayInWords(day)}</time>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground">{picked === null ? "Nothing yet." : "No change of this kind yet."}</p>
        )}
      </Section>
    </>
  );
}
