import { ArrowLeft } from "lucide-react";
import Link from "next/link";

import { UserAvatar } from "@/components/ctp/user-avatar";
import { BadgeRow } from "@/components/team-badges/team-badges";
import { weeksInWords } from "@/lib/team-badges/board";
import type { TeamBoard } from "@/lib/team-badges/service";

const TITLE = "font-heading text-3xl font-semibold";

/** One sprint in big letters, for the start of class. It has the same as the board, and nothing that only staff may see. */
export function RecapView({ board: { place, set, sprint, weeks, top, movedUp, teams } }: { board: TeamBoard }) {
  const withAny = teams.map((team) => ({ ...team, badges: team.badges.filter(({ week }) => weeks.includes(week)) })).filter(({ badges }) => badges.length > 0);
  return (
    <div className="grid gap-12">
      <header>
        <Link href={`/me/teams?board=${encodeURIComponent(place.id)}${sprint > 0 ? `&sprint=${sprint}` : ""}`} className="mb-2 flex min-h-6 w-fit items-center gap-1 text-sm font-medium text-link hover:underline hover:underline-offset-4">
          <ArrowLeft className="size-4 shrink-0" aria-hidden="true" /> Every team&apos;s badges
        </Link>
        <h1 className="font-heading text-5xl font-semibold sm:text-6xl">{sprint === 0 ? "Sprint recap" : `Sprint ${sprint} recap`}</h1>
        <p className="mt-3 text-2xl text-muted-foreground">{[weeks.length > 0 ? weeksInWords(weeks) : "", place.name].filter(Boolean).join(". ")}</p>
      </header>
      {top.length === 0 ? (
        <p className="text-2xl">No badges in this sprint yet.</p>
      ) : (
        <>
          <section aria-labelledby="top" className="grid gap-6">
            <h2 id="top" className={TITLE}>Top teams</h2>
            <ol className="grid gap-6">
              {top.map(({ place: at, team, badges }) => (
                <li key={team.id} className="flex flex-wrap items-center gap-x-8 gap-y-4 rounded-xl border border-border bg-card p-6 text-card-foreground">
                  <span className="font-heading text-5xl font-semibold"><span className="sr-only">Place </span>{at}</span>
                  <span className="min-w-48 flex-1 text-4xl font-semibold break-words">{team.name}{team.noProject && <span className="mt-1 block text-xl font-normal text-muted-foreground">No project, so homework badges only</span>}</span>
                  <BadgeRow set={set} badges={badges} label={`Badges of ${team.name}`} size="lg" />
                </li>
              ))}
            </ol>
          </section>
          {movedUp.length > 0 && (
            <section aria-labelledby="moved-up" className="grid gap-6">
              <h2 id="moved-up" className={TITLE}>Moved up</h2>
              <ul className="grid gap-6 lg:grid-cols-3">
                {movedUp.map(({ name, image, profile, level, picture }) => (
                  <li key={profile} className="flex items-center gap-4 rounded-xl border border-border bg-card p-6 text-card-foreground">
                    <span aria-hidden="true" className="flex shrink-0"><UserAvatar name={name} image={image} size="xl" /></span>
                    <span className="min-w-0 flex-1 text-2xl font-semibold break-words">{name}</span>
                    <img src={picture} alt={`${level} badge`} width={512} height={512} className="size-28 shrink-0 rounded-full" />
                  </li>
                ))}
              </ul>
            </section>
          )}
          <section aria-labelledby="every" className="grid gap-6">
            <h2 id="every" className={TITLE}>Badges every team earned</h2>
            <ul className="grid gap-6 lg:grid-cols-2">
              {withAny.map(({ id, name, badges }) => (
                <li key={id} className="grid content-start gap-3 text-2xl font-semibold">
                  {name}
                  <BadgeRow set={set} badges={badges} label={`All badges of ${name}`} size="md" />
                </li>
              ))}
            </ul>
          </section>
          <p className="text-2xl">Each sprint starts every team fresh.</p>
        </>
      )}
    </div>
  );
}
