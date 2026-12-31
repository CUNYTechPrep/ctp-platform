import { Check } from "lucide-react";
import Link from "next/link";
import { Fragment, type ReactNode } from "react";

import { More } from "@/components/advancement/card";
import { LEVELS, LEVEL_NAMES, levelLabel, type Level } from "@/lib/badges/badges";
import { LADDER, nowAndNext } from "@/lib/badges/ladder";
import { DIMENSIONS, type Dimension } from "@/lib/homework/entry";

export const LadderLink = () => (
  <Link href="/docs/levels" className="w-fit text-link underline underline-offset-4">
    See all four levels
  </Link>
);

/** What one part looks like at someone's level and at the next one. Under each other on a phone. */
export function PartAtLevels({ part, level }: { part: Dimension; level: Level }) {
  return (
    <dl className="grid gap-x-6 gap-y-2 rounded-lg bg-muted px-3 py-2 text-sm text-foreground sm:auto-cols-fr sm:grid-flow-col">
      {nowAndNext(level).map((one) => (
        <div key={one.level}>
          <dt className="font-semibold">
            {levelLabel(one.level)}, {one.is}
          </dt>
          <dd>{LADDER[one.level][part]}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Something for each of the four parts. */
export const eachPart = (show: (part: Dimension) => ReactNode) => Object.fromEntries(DIMENSIONS.map(({ id }) => [id, <Fragment key={id}>{show(id)}</Fragment>])) as Record<Dimension, ReactNode>;

/** What one part looks like at every level, folded. For a TA, whose page doesn't say what level the fellow is at. */
export function PartAtEveryLevel({ part }: { part: Dimension }) {
  return (
    <div className="text-sm">
      <More text="What each level asks for">
        <dl className="grid gap-2">
          {LEVELS.map((level) => (
            <div key={level}>
              <dt className="font-semibold">{levelLabel(level)}</dt>
              <dd>{LADDER[level][part]}</dd>
            </div>
          ))}
        </dl>
      </More>
    </div>
  );
}

/** All four parts of one level, next to a box to write in. */
export function PartsOf({ level }: { level: Level }) {
  return (
    <section aria-label={`${levelLabel(level)} in short`} className="rounded-lg bg-muted px-3 py-2 text-sm">
      <p className="font-semibold">What {levelLabel(level)} is about</p>
      <dl className="mt-1 grid gap-x-6 gap-y-1 sm:grid-cols-2">
        {DIMENSIONS.map(({ id, name }) => (
          <div key={id}>
            <dt className="font-medium">{name}</dt>
            <dd>{LADDER[level][id]}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

const Accepted = ({ count }: { count: number }) =>
  count > 0 ? (
    <p className="flex items-center gap-1.5 text-sm font-medium">
      <Check className="size-4 shrink-0 text-primary" aria-hidden="true" />
      {count} accepted
    </p>
  ) : (
    <p className="text-sm text-muted-foreground">None accepted yet</p>
  );

/** Each part at someone's level and at the next one. `accepted` says under its name how many of their claims were accepted. */
export function RubricParts({ level, accepted, heading: Heading = "h4" }: { level: Level; accepted?: Record<Dimension, number>; /** One level under the title it's in. */ heading?: "h3" | "h4" }) {
  return (
    <ul className="grid gap-3">
      {DIMENSIONS.map(({ id, name }) => (
        <li key={id} className="grid gap-1 sm:grid-cols-[9rem_1fr] sm:gap-4">
          <div className="grid content-start gap-0.5 sm:py-2">
            <Heading className="font-medium">{name}</Heading>
            {accepted && <Accepted count={accepted[id]} />}
          </div>
          <PartAtLevels part={id} level={level} />
        </li>
      ))}
    </ul>
  );
}

/** All four parts at someone's level and at the next one. */
export function RubricRows({ level }: { level: Level }) {
  const [, next] = nowAndNext(level);
  return (
    <section id="what-levels-ask" aria-label="What the levels ask for" className="grid scroll-mt-20 gap-3">
      <h3 className="font-heading text-lg font-semibold">{next ? `What ${levelLabel(level)} and ${levelLabel(next.level)} ask for` : `What ${levelLabel(level)} asks for`}</h3>
      <RubricParts level={level} />
      <LadderLink />
    </section>
  );
}

/** The whole table, for the help page. On a phone each level is a list of its own. */
export function LadderTable() {
  return (
    <div className="my-6 grid gap-6">
      {LEVELS.map((level) => (
        <section key={level} aria-label={levelLabel(level)} className="rounded-xl border border-border bg-card p-4 text-card-foreground">
          <h2 className="font-heading text-lg font-semibold">
            {levelLabel(level)}, {LEVEL_NAMES[level].name}
          </h2>
          <p className="text-muted-foreground">{LEVEL_NAMES[level].about}</p>
          <dl className="mt-3 grid gap-x-6 gap-y-3 sm:grid-cols-2">
            {DIMENSIONS.map(({ id, name }) => (
              <div key={id}>
                <dt className="font-semibold">{name}</dt>
                <dd>{LADDER[level][id]}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </div>
  );
}
