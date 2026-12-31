import type { ReactNode } from "react";

import { EmptyState } from "@/components/ctp/empty-state";
import { PageHeader } from "@/components/ctp/page-header";
import { WhoSeesIt } from "@/components/ctp/who-sees-it";
import { FilterLinks } from "@/components/homework/filter-links";
import { CHANGE_KINDS } from "@/lib/ai/account-changes";
import type { FinishedMonth } from "@/lib/ai/account-usage";
import type { PartnerPage } from "@/lib/ai/partner-account";

import { dayInWords, partnerHref, PickAccount, Section } from "../partner-frame";
import { MonthList } from "./month-list";

type Props = { page: Exclude<PartnerPage<"history">, { state: "not-theirs" }>; /** The keys they brought, with what everyone used of each in the months before. */ keys: { short: string; name: string; months: FinishedMonth[] | null }[]; /** The router didn't answer, so they may have some. */ keysUnavailable?: boolean; /** Right under the bar: what's wrong with their keys. */ over: ReactNode };

/** What was used in the months that are over, and what was changed on the account. */
export function PartnerHistoryView({ page, keys, keysUnavailable = false, over }: Props) {
  const account = page.state === "ok" ? page.account : null;
  return (
    <div>
      <PageHeader title="History" description="What everyone used together in each month, and what was changed." note={<WhoSeesIt quiet open>You and the CTP staff who handle AI accounts can see this.</WhoSeesIt>} />
      {over}
      <div className="flex min-w-0 flex-col gap-8">
        {page.state === "ok" && <PickAccount part="history" accounts={page.accounts} picked={page.account.id} />}
        {account && <Section id="months" title={`Past months of ${account.name}`}><MonthList months={account.months} /></Section>}
        {keys.map(({ short, name, months }) => <Section key={short} id={`months-${short}`} title={`Past months of ${name}`}><MonthList months={months} /></Section>)}
        {keysUnavailable && <Section id="own-keys" title="Your own AI keys"><p>We can&apos;t reach their past months right now. Try again in a minute.</p></Section>}
        {account && (
          <Section id="changes" title="Changes" body="What was changed on the account since it's yours, the newest first.">
            <FilterLinks label="Kind of change" options={[{ href: partnerHref("history", account.id), text: "All", current: account.picked === null }, ...Object.entries(CHANGE_KINDS).map(([kind, text]) => ({ href: partnerHref("history", account.id, kind), text, current: kind === account.picked }))]} />
            {account.changes.length > 0 ? (
              <ul aria-labelledby="changes" className="max-w-xl divide-y divide-border rounded-lg border border-border text-sm">
                {account.changes.map(({ day, text }, index) => (
                  <li key={index} className="flex flex-wrap justify-between gap-x-4 p-3">
                    <span className="min-w-0 break-words">{text}</span>
                    <time dateTime={day} className="text-muted-foreground">{dayInWords(day)}</time>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-muted-foreground">{account.picked === null ? "Nothing yet." : "No change of this kind yet."}</p>
            )}
          </Section>
        )}
        {page.state === "unavailable" && <EmptyState title="Not available right now" body="We can't reach your account right now. Try again in a minute." />}
        {page.state === "none" && !keysUnavailable && keys.length === 0 && <EmptyState title="Nothing yet" body="It starts once you have an AI account here, or connect a key on Your models." />}
      </div>
    </div>
  );
}
