import { TriangleAlert } from "lucide-react";

import type { MonthSoFar } from "@/lib/ai/account-usage";
import { dollars } from "@/lib/ai/code-use";

import { OwnerLimitForm } from "./owner-limit-form";
import { inAndOut } from "./months/month-list";
import { PartnerFrame, Section, type ViewProps } from "./partner-frame";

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

/** The first page about the account an EPL partner owns: how much of it is used, and its limits. */
export const PartnerView = ({ page }: ViewProps<"account">) => (
  <PartnerFrame page={page} part="account" title="Your AI account" description="The account you own: how much of it is used, and your limit.">
    {({ id, name, used, newThisMonth, ctpLimit, ownLimit, holds, tooLow }) => (
      <>
        <Section id="account" title={name} body="What everyone on the account used together. The dollars are worked out from the tokens, so your provider's bill can be a little different. Months start on the 1st, at midnight UTC.">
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
        </Section>
        <Section id="own-limit" title="Your monthly limit" body="Everything on this account stops when it's reached, until the 1st. The lower one of your limit and CTP's holds.">
          <OwnerLimitForm account={id} limit={ownLimit} ctpLimit={ctpLimit} />
        </Section>
      </>
    )}
  </PartnerFrame>
);
