import { CircleSlash, Flag, Lock } from "lucide-react";

import { AppLink } from "@/components/ctp/app-link";
import { ProgressBadge } from "@/components/homework/progress-badge";
import { KIND } from "@/components/homework/week-list";
import { Badge } from "@/components/ui/badge";
import type { FeedItem, FeedState, HomeworkFeed as Feed } from "@/lib/homework/feed";
import { formatClassTime } from "@/lib/homework/weeks";

/** What fits before the rest is folded away. */
const SHOWN = 8;

const WHEN: Record<FeedState, string> = { "not-started": "Due", started: "Due", "past-due": "Was due", "turned-in": "Turned in", "turned-in-late": "Turned in", "excuse-asked": "Asked", excused: "Excused", "not-excused": "Answered" };

function Items({ items }: { items: FeedItem[] }) {
  return (
    <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card text-card-foreground">
      {items.map(({ itemId, week, title, kind, state, startedLate, at, href, shared }) => {
        const { label, icon: Icon } = KIND[kind];
        return (
          <li key={itemId} className="relative flex flex-wrap items-center gap-x-4 gap-y-2 p-4 has-[a]:hover:bg-muted/60">
            <Icon className="size-5 shrink-0 text-primary" aria-hidden="true" />
            <div className="min-w-0 flex-1 basis-56">
              <p className="text-sm text-muted-foreground">
                Week {week}, {label.toLowerCase()}
              </p>
              {href ? (
                <AppLink href={href} className="font-medium after:absolute after:inset-0 hover:underline hover:underline-offset-4">
                  {title}
                </AppLink>
              ) : (
                <p className="font-medium">{title}</p>
              )}
              <p className="text-sm text-muted-foreground">
                {at ? `${WHEN[state]} ${formatClassTime(at)}` : "No due date yet"}
                {startedLate && ". Started, not turned in"}
              </p>
              {shared && (
                <p className="mt-1 text-sm break-words whitespace-pre-wrap">
                  <Flag className="mr-1.5 inline size-3.5 text-primary" aria-hidden="true" />
                  Picked to share in class{shared.note ? `: ${shared.note}` : ""}
                </p>
              )}
            </div>
            {state === "not-excused" ? (
              <Badge variant="outline" className="w-fit shrink-0 gap-1.5 whitespace-nowrap">
                <CircleSlash className="size-3.5" aria-hidden="true" /> Not excused
              </Badge>
            ) : (
              <ProgressBadge progress={state} />
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** One of the two lists. What doesn't fit is folded away. */
function Group({ title, items, rest }: { title: string; items: FeedItem[]; rest: string }) {
  if (items.length === 0) return null;
  const more = items.slice(SHOWN);
  return (
    <div className="grid gap-2">
      <h3 className="font-heading text-base font-semibold">{title}</h3>
      <Items items={items.slice(0, SHOWN)} />
      {more.length > 0 && (
        <details>
          <summary className="w-fit cursor-pointer rounded-md py-1 text-sm font-medium text-link">
            {rest} ({more.length})
          </summary>
          <div className="mt-2">
            <Items items={more} />
          </div>
        </details>
      )}
    </div>
  );
}

/** A fellow's homework: what's still to do, then what's turned in. A page only has it for that fellow and the people who read their work. */
export function HomeworkFeed({ feed: { own, todo, items, dropped } }: { feed: Feed }) {
  return (
    <section aria-labelledby="homework-feed" className="grid gap-4">
      <div>
        <h2 id="homework-feed" className="font-heading text-xl font-semibold">
          Homework
        </h2>
        <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
          <Lock className="size-3.5 shrink-0" aria-hidden="true" />
          {own ? "Nobody but you and the TAs and instructors of your track can see this. The CTP staff who look after your track can read the weekly entries you turned in, and see for each week whether your homework came in on time." : "Nobody but this fellow and the TAs and instructors of their track can see this. The CTP staff who look after their track can read the weekly entries they turned in."}
        </p>
      </div>
      {todo.length + items.length === 0 && <p className="text-muted-foreground">{dropped ? "Nothing was turned in." : "No homework yet."}</p>}
      <Group title="To do" items={todo} rest="More to do" />
      <Group title={dropped ? "Turned in" : "Turned in and excuses"} items={items} rest="Earlier homework" />
    </section>
  );
}
