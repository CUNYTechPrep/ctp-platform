import type { FinishedMonth } from "@/lib/ai/account-usage";

import { PartnerFrame, type ViewProps } from "../partner-frame";

const MONTH = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "long", year: "numeric" });

const million = (count: number) => (count === 0 ? "under 1 million" : `${(count / 1_000_000).toLocaleString("en-US")} million`);
const inWords = (month: FinishedMonth) => (month.state === "few" ? "Not enough use to show" : month.state === "no-tokens" ? "Tokens aren't available for this month" : `About ${million(month.tokensIn)} in, ${million(month.tokensOut)} out`);

/** What the account used in the months that are over. */
export const PartnerMonthsView = ({ page }: ViewProps<"months">) => (
  <PartnerFrame page={page} part="months" title="Past usage" description="How many tokens your account used each month.">
    {({ months }) =>
      months === null ? (
        <p className="text-muted-foreground">These numbers aren&apos;t available right now.</p>
      ) : months.length === 0 ? (
        <p className="text-muted-foreground">No full month yet.</p>
      ) : (
        <dl className="max-w-xl divide-y divide-border rounded-lg border border-border">
          {months.map((month) => (
            <div key={month.month} className="flex flex-wrap justify-between gap-x-4 p-3">
              <dt>{MONTH.format(new Date(`${month.month}-01T00:00:00Z`))}</dt>
              <dd className={month.state !== "ok" ? "text-sm text-muted-foreground" : "font-medium tabular-nums"}>{inWords(month)}</dd>
            </div>
          ))}
        </dl>
      )
    }
  </PartnerFrame>
);
