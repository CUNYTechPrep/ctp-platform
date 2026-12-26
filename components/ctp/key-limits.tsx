import { TriangleAlert } from "lucide-react";

import { LIMIT_NAMES, PERIODS, limitAmount, type KeyPart } from "@/lib/ai/limit-names";

const shareOf = ({ used, limit }: KeyPart) => (limit ? Math.min(used / limit, 1) : 0);
const warningOf = (part: KeyPart) => (shareOf(part) >= 1 ? "Used up" : shareOf(part) >= 0.8 ? "Close to the limit" : null);

/** What one key used of each part it works for, beside the limit. The words say all that the bars show. */
export function KeyLimits({ parts, label }: { parts: KeyPart[]; /** Whose or which key's, for a screen reader. */ label: string }) {
  return (
    <ul aria-label={label} className="grid min-w-0 gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
      {parts.map((part) => {
        const { name, used, limit, unit, period, own } = part;
        const warning = warningOf(part);
        return (
          <li key={name} className="grid min-w-0 content-start gap-1 text-sm whitespace-normal">
            <span className="font-medium">{LIMIT_NAMES[name]}</span>
            <span className="text-muted-foreground">
              <strong className="font-medium text-foreground tabular-nums">{limitAmount(used, unit)}</strong>{" "}
              {limit === 0 ? `used this ${period}. Turned off now` : limit === null ? `used this ${period}, with no limit for the ${period}` : `of ${limitAmount(limit, unit)} ${PERIODS[period]}`}
              {own && <span className="block">Only for this key</span>}
            </span>
            {limit !== null && limit > 0 && (
              <span aria-hidden="true" className="block h-1.5 overflow-hidden rounded-sm bg-muted">
                <span className="block h-full rounded-r-sm bg-chart-1" style={{ width: `${shareOf(part) * 100}%` }} />
              </span>
            )}
            {warning && (
              <span className="flex items-center gap-1.5 font-medium">
                <TriangleAlert aria-hidden="true" className="size-4 shrink-0" /> {warning}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Said once, next to a list that has such a part. */
export const claudeNote = (parts: KeyPart[]) => (parts.some(({ name, limit }) => limit === null && (name === "generate" || name === "vision")) ? "Text and images without a limit for the month still stop at the hourly limit for all the Claude models together." : null);
