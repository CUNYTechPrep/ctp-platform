import { TriangleAlert } from "lucide-react";

import { LIMIT_NAMES, PERIODS, limitAmount, shareOf, warningOf, type KeyPart } from "@/lib/ai/limit-names";
import { cn } from "@/lib/utils";

/** What one key used of each part it works for, beside the limit. The words say all that the bars show. */
export function KeyLimits({ parts, label, left = false, narrow = false }: { parts: KeyPart[]; /** Says what's left, too. */ left?: boolean; /** One under the other, for a card. */ narrow?: boolean; /** Whose or which key's, for a screen reader. */ label: string }) {
  return (
    <ul aria-label={label} className={cn("grid min-w-0 gap-x-6 gap-y-3", !narrow && "sm:grid-cols-2 lg:grid-cols-3")}>
      {parts.map((part) => {
        const { name, used, limit, unit, period, own } = part;
        const warning = warningOf(part);
        return (
          <li key={name} className="grid min-w-0 content-start gap-1 text-sm whitespace-normal">
            <span className="font-medium">{LIMIT_NAMES[name]}</span>
            <span className="text-muted-foreground">
              <strong className="font-medium text-foreground tabular-nums">{limitAmount(used, unit)}</strong>{" "}
              {limit === 0 ? `used this ${period}. Turned off now` : limit === null ? `used this ${period}, with no limit for the ${period}` : `of ${limitAmount(limit, unit)} ${PERIODS[period]}`}
              {left && limit !== null && limit > 0 && `, ${limitAmount(Math.max(limit - used, 0), unit)} left`}
              {own && <span className="block">Different from the usual limit</span>}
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

/** All parts of one key: the used ones first, and the others under a line that opens. Every key has the same limits, so those only take up room. */
export function KeyUse({ parts, whose, left = false }: { parts: KeyPart[]; /** In a card that also says what's left. */ left?: boolean; /** Like "key models-1", for a screen reader. */ whose: string }) {
  const [used, unused] = [parts.filter((part) => part.used > 0), parts.filter((part) => part.used === 0)];
  return (
    <>
      {used.length > 0 && <KeyLimits parts={used} label={`Limits of ${whose}`} left={left} narrow={left} />}
      {unused.length > 0 && (
        <details className="text-sm">
          <summary className="w-fit cursor-pointer rounded-sm text-muted-foreground">
            {used.length > 0 ? `${unused.length} more, not used` : "Nothing used"}
            <span className="sr-only"> with {whose}</span>. Show the limits
          </summary>
          <div className="pt-3">
            <KeyLimits parts={unused} label={`Limits of ${whose} for what it didn't use`} left={left} narrow={left} />
          </div>
        </details>
      )}
    </>
  );
}

/** Said once, next to a list that has such a part. */
export const claudeNote = (parts: KeyPart[]) => (parts.some(({ name, limit }) => limit === null && (name === "generate" || name === "vision")) ? "Text and images without a limit for the month still stop at the hourly limit for all the Claude models together." : null);
