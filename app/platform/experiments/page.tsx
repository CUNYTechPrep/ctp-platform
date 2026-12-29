import type { Metadata } from "next";

import { withViewer } from "@/lib/auth/session";
import { LOCKED_FLAGS } from "@/lib/experiments/locked-flags";
import { loadExperiments, RESULT_DAYS } from "@/lib/experiments/results";
import { can } from "@/lib/permissions";
import { openDashboard } from "@/lib/platform/access";
import { FEATURES } from "@/lib/platform/features";
import { flagAccess } from "@/lib/platform/flag-access";

import { PlatformFrame, TESTS } from "../platform-frame";
import { ExperimentsView, type Stoppable } from "./experiments-view";

export const metadata: Metadata = { title: "Experiments | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

// Whoever can open the dashboard sees what came of each test, as counts. Whoever may change the flag can stop its test.
export default async function ExperimentsPage() {
  const { user } = await openDashboard(`/platform/${TESTS.slug}`);
  const { experiments, access } = await withViewer(async (_session, db) => ({ experiments: await loadExperiments(db, new Date()), access: await flagAccess(db, user) }));
  const stoppable: Stoppable = Object.fromEntries(
    experiments.flatMap(({ key, flag, test }) => (flag && test && (access === "all" || (access === "unlocked" && !LOCKED_FLAGS.includes(flag))) ? [[key, { flag, test }]] : [])),
  );
  return (
    <PlatformFrame views={FEATURES.filter(({ view }) => view)} slug={TESTS.slug} title="Experiments" description="Tests of two or more versions of a feature, and what came of them." days={null} admin={can(user, "admin.open")}>
      <ExperimentsView experiments={experiments} days={RESULT_DAYS} stoppable={stoppable} />
    </PlatformFrame>
  );
}
