import Link from "next/link";
import type { ReactNode } from "react";

import { EmptyState } from "@/components/ctp/empty-state";
import { PageCard } from "@/components/ctp/page-card";
import { PageHeader } from "@/components/ctp/page-header";
import { WhoSeesIt } from "@/components/ctp/who-sees-it";
import { Button } from "@/components/ui/button";
import type { PartnerPage } from "@/lib/ai/partner-account";

import { MonthSoFar } from "../month-so-far";
import { OwnerLimitForm } from "../owner-limit-form";
import { MODELS, partnerHref, PickAccount } from "../partner-frame";

/** The one thing an owner can change about their account, with the numbers they need to pick it. */
export function PartnerLimitView({ page, over }: { page: Exclude<PartnerPage<"limit">, { state: "not-theirs" }>; /** Right under the bar: what's wrong with their keys. */ over: ReactNode }) {
  const account = page.state === "ok" ? page.account : null;
  return (
    <div>
      <PageHeader
        back={{ href: partnerHref("dashboard", account?.id), text: "Dashboard" }}
        title="Your limit"
        facts={account?.name}
        description="The most that everyone on your account can spend together in a month."
        note={<WhoSeesIt quiet open>You and the CTP staff who handle AI accounts can see this.</WhoSeesIt>}
      />
      {over}
      <div className="grid max-w-3xl gap-4">
        {page.state === "ok" && <PickAccount part="limit" accounts={page.accounts} picked={page.account.id} />}
        {account && (
          <>
            <PageCard id="own-limit" title="Change your monthly limit" main>
              <p className="max-w-prose">Everything on this account stops when it&apos;s reached, until the 1st. 0 stops everything now. The lower one of your limit and CTP&apos;s holds.</p>
              {/* The key makes it start over for another account, so an amount never goes to the wrong one. */}
              <OwnerLimitForm key={account.id} account={account.id} limit={account.ownLimit} ctpLimit={account.ctpLimit} />
            </PageCard>
            <PageCard id="account" title="This month">
              <MonthSoFar month={account} />
            </PageCard>
          </>
        )}
        {page.state === "unavailable" && <EmptyState title="Not available right now" body="We can't reach your account right now. If you have one, its limits still hold. Try again in a minute." />}
        {page.state === "none" && (
          <EmptyState
            title="No account yet"
            body="CTP connects an account to you first. The limits of a key of your own are on Your models."
            action={<Button asChild variant="outline"><Link href={MODELS}>Your models</Link></Button>}
          />
        )}
      </div>
    </div>
  );
}
