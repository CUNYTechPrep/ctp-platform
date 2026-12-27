import { PartnerFrame, type ViewProps } from "../partner-frame";

const MONTH = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "long", year: "numeric" });

/** What the account used in the months that are over. */
export const PartnerMonthsView = ({ page }: ViewProps<"months">) => (
  <PartnerFrame page={page} part="months" title="Months before" description="For everyone who used it, also who was removed since. It's an estimate from list prices, so the bill can be a little different.">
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
              <dd className={month.dollars === null ? "text-sm text-muted-foreground" : "font-medium tabular-nums"}>{month.dollars === null ? "Not enough use to show" : `About $${month.dollars.toLocaleString("en-US")}`}</dd>
            </div>
          ))}
        </dl>
      )
    }
  </PartnerFrame>
);
