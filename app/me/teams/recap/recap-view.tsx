import { ArrowLeft } from "lucide-react";
import Link from "next/link";

import { UserAvatar } from "@/components/ctp/user-avatar";
import { BadgeRow, Streak } from "@/components/team-badges/team-badges";
import { appInWords, weeksInWords } from "@/lib/team-badges/board";
import type { TeamBoard } from "@/lib/team-badges/service";

const TITLE = "font-heading text-3xl font-semibold";

/** One sprint in big letters, for the start of class. It has the same as the board, and nothing that only staff may see. */
export function RecapView({ board: { place, set, sprint, weeks, running, together, apps, movedUp, teams } }: { board: TeamBoard }) {
  // A name with nothing next to it would point at a team, so it isn't here.
  const withAny = sprint === 0 ? [] : teams.filter(({ badges }) => badges.length > 0);
  return (
    <div className="grid gap-12">
      <header>
        <Link href={`/me/teams?board=${encodeURIComponent(place.id)}${sprint > 0 ? `&sprint=${sprint}` : ""}`} className="mb-2 flex min-h-6 w-fit items-center gap-1 text-sm font-medium text-link hover:underline hover:underline-offset-4">
          <ArrowLeft className="size-4 shrink-0" aria-hidden="true" /> Sprint recap
        </Link>
        <h1 className="font-heading text-5xl font-semibold sm:text-6xl">{sprint === 0 ? "Sprint recap" : `Sprint ${sprint} recap`}</h1>
        <p className="mt-3 text-2xl text-muted-foreground">{[weeks.length > 0 ? weeksInWords(weeks) : "", place.name].filter(Boolean).join(". ")}</p>
      </header>
      {withAny.length === 0 ? (
        <p className="text-2xl">No badges {running || sprint === 0 ? "yet" : "in this sprint"}.</p>
      ) : (
        <>
          {together.length > 0 && (
            <section aria-labelledby="together" className="grid gap-6">
              <h2 id="together" className={TITLE}>What we did together</h2>
              <ul className="grid gap-6 lg:grid-cols-2">
                {together.map(({ kind: id, done, of }) => {
                  const kind = set.kinds.find((one) => one.id === id)!;
                  return (
                    <li key={id} className="flex items-center gap-6 rounded-xl border border-border bg-card p-6 text-card-foreground">
                      <img src={kind.picture} alt="" width={512} height={512} className="size-20 shrink-0 sm:size-28 rounded-full" />
                      <span className="min-w-0 flex-1 text-2xl font-semibold sm:text-3xl">{done} of {of} {of === 1 ? "team" : "teams"} {kind.together}{running ? " so far" : ""}</span>
                    </li>
                  );
                })}
              </ul>
              {apps.length > 0 && <ul aria-label="For each app" className="grid gap-3 text-2xl">{apps.map((app) => <li key={app.name} className="break-words">{appInWords(app, running)}</li>)}</ul>}
            </section>
          )}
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
          <section aria-labelledby="teams" className="grid gap-6">
            <h2 id="teams" className={TITLE}>Badges, from A to Z</h2>
            <ul className="grid items-start gap-6 lg:grid-cols-2">
              {withAny.map(({ id, name, noProject, badges, streak }) => (
                <li key={id} className="grid content-start gap-4 rounded-xl border border-border bg-card p-6 text-card-foreground">
                  <span className="text-3xl font-semibold break-words">{name}{noProject && <span className="mt-1 block text-xl font-normal text-muted-foreground">No project, so homework badges only</span>}</span>
                  <BadgeRow set={set} badges={badges} label={`Badges of ${name}`} size="lg" />
                  {set.kinds.map((kind) => <Streak key={kind.id} kind={kind} weeks={streak} size="lg" />)}
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}
