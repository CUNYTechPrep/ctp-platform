import type { FinishedMonth } from "@/lib/ai/account-usage";
import { inTokens } from "@/lib/ai/brought";

const MONTH = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "long", year: "numeric" });

export const inAndOut = ({ tokensIn, tokensOut }: { tokensIn: number; tokensOut: number }) => `${inTokens(tokensIn)} in, ${tokensOut.toLocaleString("en-US")} out`;

/** The tokens of each month that's over. */
export function MonthList({ months }: { months: FinishedMonth[] | null }) {
  if (months === null) return <p className="text-muted-foreground">These numbers aren&apos;t available right now.</p>;
  if (months.length === 0) return <p className="text-muted-foreground">No full month yet.</p>;
  return (
    <dl className="max-w-xl divide-y divide-border rounded-lg border border-border">
      {months.map((month) => (
        <div key={month.month} className="flex flex-wrap justify-between gap-x-4 p-3">
          <dt>{MONTH.format(new Date(`${month.month}-01T00:00:00Z`))}</dt>
          <dd className={month.state === "ok" ? "font-medium tabular-nums" : "text-sm text-muted-foreground"}>{month.state === "ok" ? inAndOut(month) : "Tokens aren't available for this month"}</dd>
        </div>
      ))}
    </dl>
  );
}
