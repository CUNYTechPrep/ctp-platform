import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { PageHeader } from "@/components/ctp/page-header";
import { SendClaim } from "@/components/homework/send-claim";
import { getRouter } from "@/lib/ai/classroom-router";
import { answeredVersion } from "@/lib/badges/claim-history";
import { DIMENSIONS } from "@/lib/homework/entry";
import { loadEntryWork } from "@/lib/homework/entry-work";
import { canStillChange, loadProblem } from "@/lib/homework/fellow";
import { loadOwnEntry } from "@/lib/homework/own-claims";
import { withHomeworkReader } from "@/lib/homework/page-access";
import { weekParam } from "@/lib/homework/weeks";

export const metadata: Metadata = { title: "Change your claim | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

/** One part of a weekly entry that got "not yet", to change and send again. Only for the fellow who wrote it. */
export default async function ChangeClaimPage({ params }: { params: Promise<{ week: string; slug: string; part: string }> }) {
  const { week: weekText, slug, part: partText } = await params;
  const week = weekParam(weekText);
  const dimension = DIMENSIONS.find(({ id }) => id === partText);
  if (week === null || !dimension || !/^[a-z0-9-]+$/.test(slug)) notFound();
  const { id: part, name } = dimension;
  const back = `/homework/week/${week}/${slug}`;
  const [router, { entry, title, userId, work, over }] = await Promise.all([
    getRouter(),
    withHomeworkReader(`${back}/claim/${part}`, async ({ session, viewer, place, canWork }, db) => {
      if (!place || !canWork) notFound();
      const [userId, now] = [session.user.id, new Date()];
      // The same check as on the entry's own page.
      const problem = (await loadProblem(db, place, userId, week, slug, false, now)) ?? notFound();
      const entry = (await loadOwnEntry(db, userId, { itemId: problem.itemId }, now)) ?? notFound();
      return { entry, title: problem.title, userId, work: await loadEntryWork(db, viewer, userId, week, now), over: !canStillChange("SUBMITTED", problem.due, now) };
    }),
  ]);
  const state = entry.feedback[part];
  // Someone accepted it since, it never got a "not yet", they moved up, or the semester is over. The entry says where it stands.
  if (!state.feedback?.notYet || entry.closed.includes(part) || entry.ended) redirect(back);
  return (
    <div>
      <PageHeader back={{ href: back, text: `${title}, Week ${week}` }} title={`Change your ${name} claim`} description={over ? `Week ${week} is over, and only a claim with “Not yet” can still change.` : "It stays open until it's accepted, also after the entry is due."} />
      <SendClaim
        // Nothing typed here stays on the page when someone else signs in, or once there's a new answer.
        key={`${userId} ${entry.submissionId} ${part} ${state.feedback.at}`}
        itemId={entry.itemId}
        userId={userId}
        part={part}
        claims={entry.claims}
        state={state}
        answered={answeredVersion(entry.rounds[part], entry.submittedAt?.toISOString() ?? null)}
        level={work?.level ?? null}
        work={part === "agents" ? work : null}
        toClaude={router !== null}
        back={back}
      />
    </div>
  );
}
