import { TriangleAlert } from "lucide-react";

import type { Share } from "@/lib/ai/account-usage";
import { dollars } from "@/lib/ai/code-use";

import { OwnerLimitForm } from "./owner-limit-form";
import { PartnerFrame, Section, type ViewProps } from "./partner-frame";

const Tile = ({ label, value, more }: { label: string; value: string; more?: string }) => (
  <div className="rounded-lg border border-border p-4">
    <dt className="text-sm text-muted-foreground">{label}</dt>
    <dd className="font-heading text-2xl font-semibold tabular-nums">{value}</dd>
    {more && <dd className="text-sm text-muted-foreground">{more}</dd>}
  </div>
);

function shareInWords(share: Share): { value: string; more: string } {
  if (share.state === "few") return { value: "Not yet", more: "There isn't enough use yet to show" };
  if (share.state === "no-limit") return { value: "No limit", more: "There's no monthly limit to compare with" };
  if (share.state === "unavailable") return { value: "Not available", more: "Try again in a minute" };
  const value = share.percent === 0 ? "Under 10%" : share.percent === 100 ? "All of it" : `${share.percent}%`;
  return { value, more: "Of the monthly limit, up to yesterday" };
}

/** The first page about the account an EPL partner owns: how much of it is used, and its limits. */
export const PartnerView = ({ page }: ViewProps<"account">) => (
  <PartnerFrame page={page} part="account" title="Your Claude account" description="The account you own: about how much of it is used, and your limit.">
    {({ id, name, share, ctpLimit, ownLimit, holds, tooLow }) => (
      <>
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
      </>
    )}
  </PartnerFrame>
);
