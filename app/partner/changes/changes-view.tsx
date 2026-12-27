import { FilterLinks } from "@/components/homework/filter-links";
import { CHANGE_KINDS } from "@/lib/ai/account-changes";

import { dayInWords, PartnerFrame, partnerHref, type ViewProps } from "../partner-frame";

/** What was changed on the account, with a filter. */
export const PartnerChangesView = ({ page }: ViewProps<"changes">) => (
  <PartnerFrame page={page} part="changes" title="Changes" description="What was changed on this account since it's yours, the newest first.">
    {({ id, changes, picked }) => (
      <div className="grid gap-3">
        <FilterLinks label="Kind of change" options={[{ href: partnerHref("changes", id), text: "All", current: picked === null }, ...Object.entries(CHANGE_KINDS).map(([kind, text]) => ({ href: partnerHref("changes", id, kind), text, current: kind === picked }))]} />
        {changes.length > 0 ? (
          <ul aria-label="Changes" className="max-w-xl divide-y divide-border rounded-lg border border-border text-sm">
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
      </div>
    )}
  </PartnerFrame>
);
