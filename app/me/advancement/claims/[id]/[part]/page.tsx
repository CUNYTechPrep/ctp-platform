import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { claimHistory } from "@/lib/badges/claim-history";
import { DIMENSIONS } from "@/lib/homework/entry";
import { fellowPlace } from "@/lib/homework/access";
import { loadWeeks } from "@/lib/homework/fellow";
import { loadOwnEntry } from "@/lib/homework/own-claims";
import { claimPage } from "@/lib/homework/weeks";

import { openPage } from "../../../../open-page";
import { ClaimView } from "./claim-view";

export const metadata: Metadata = { title: "Your claim | Your dashboard | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

/** Every version of one part of a weekly entry, and every answer to it, for the fellow who wrote it. */
export default async function OwnClaimPage({ params }: { params: Promise<{ id: string; part: string }> }) {
  const { id, part: partText } = await params;
  const dimension = DIMENSIONS.find((one) => one.id === partText);
  if (!dimension) notFound();
  const { data, frame } = await openPage("/me/advancement", async (db, { viewer, userId, now }) => {
    const entry = (await loadOwnEntry(db, userId, { submissionId: id }, now)) ?? notFound();
    const place = fellowPlace(viewer);
    const weeks = place ? await loadWeeks(db, place, userId, now) : [];
    // One from a semester before can't change anymore, and can have the same address as one of now.
    const its = entry.ended ? undefined : weeks.find(({ week, items }) => week === entry.week && items.some(({ slug }) => slug === entry.slug));
    const open = weeks.filter(({ due }) => due === null || due > now).flatMap(({ week, items }) => items.filter(({ kind, progress }) => kind === "ENTRY" && (progress === "started" || progress === "not-started")).map(({ slug }) => `/homework/week/${week}/${slug}`));
    return { entry, isTheirs: its !== undefined, over: its === undefined || (its.due !== null && its.due <= now), write: open[0] ?? null };
  });
  const { entry, isTheirs, over, write } = data;
  const { feedback } = entry.feedback[dimension.id];
  const home = `/homework/week/${entry.week}/${entry.slug}`;
  return (
    <ClaimView
      frame={frame}
      part={dimension}
      week={entry.week}
      claims={entry.claims}
      feedback={feedback}
      steps={claimHistory({ claim: entry.claims[dimension.id], rounds: entry.rounds[dimension.id], submittedAt: entry.submittedAt?.toISOString() ?? null })}
      over={over}
      closed={entry.closed.includes(dimension.id)}
      change={!isTheirs ? null : feedback?.notYet && !entry.closed.includes(dimension.id) ? `${claimPage(entry.week, entry.slug)}/${dimension.id}` : over ? null : home}
      write={write}
    />
  );
}
