import { TriangleAlert } from "lucide-react";

import { Figure, Figures } from "@/components/ctp/meter";
import type { MonthSoFar as Used } from "@/lib/ai/account-usage";
import { dollars } from "@/lib/ai/code-use";
import type { PartnerMonth } from "@/lib/ai/partner-account";

import { inAndOut } from "./history/month-list";

function usedInTokens(used: Used): string {
  if (used.state !== "ok") return "Try again in a minute";
  const { tokensIn, tokensOut } = used;
  return tokensIn === null || tokensOut === null ? "Tokens aren't available for this month" : inAndOut({ tokensIn, tokensOut });
}

/** What's used and the two limits, on the dashboard and where they change theirs. */
export function MonthSoFar({ month: { used, newThisMonth, ctpLimit, ownLimit, holds, tooLow } }: { month: PartnerMonth }) {
  return (
    <>
      <Figures>
        <Figure name="Used" value={used.state === "ok" ? dollars(used.usd) : "Not available"} note={usedInTokens(used)} />
        <Figure name="Your limit" value={ownLimit === null ? "None" : dollars(ownLimit)} note={ownLimit !== null && ownLimit === holds && ctpLimit !== null ? "This one holds" : undefined} />
        <Figure name="CTP's limit" value={ctpLimit === null ? "None" : dollars(ctpLimit)} note={ctpLimit !== null && ctpLimit === holds && ownLimit !== null && ownLimit !== holds ? "This one holds" : undefined} />
      </Figures>
      {newThisMonth && <p>This account became yours this month. What was used on it before that counts too.</p>}
      {tooLow && holds !== null && (
        <p className="flex items-start gap-2.5 rounded-xl bg-accent px-3.5 py-2.5 text-accent-foreground">
          <TriangleAlert aria-hidden="true" className="mt-1 size-4 shrink-0" />
          <span>The limits of the fellows&apos; keys add up to more than this account has. Spending stops at {dollars(holds)} a month. Contact CTP to adjust the limits of the keys.</span>
        </p>
      )}
      <p className="text-sm text-muted-foreground">What everyone on the account used together. The dollars are worked out from the tokens, so your provider&apos;s bill can be a little different. Months start on the 1st, at midnight UTC.</p>
    </>
  );
}
