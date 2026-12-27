// What's kept of an account that staff removed: who it was, their homework, what they used
// of Claude's help, and their router keys. The page checks that it's staff.
// Opening the work itself goes through lib/homework/access.ts.

import { loadAllTokensOf } from "../ai/token-use";
import { loadVoiceOf } from "../ai/voice-use";
import type { Db } from "../auth/store";
import { progressOf, type Progress } from "../homework/fellow";
import { titlesFor } from "../homework/out";
import { rolesOf } from "../roles";
import { closedMetadataSchema } from "./remove-account";
import { SEMESTER_NAME, semesterName } from "../semesters";

export type KeptWork = { itemId: string; week: number; position: number; cohort: string; title: string; progress: Progress | "not-excused"; submittedAt: Date | null; /** Null when they only asked to be excused. */ submissionId: string | null };

export async function loadClosedAccount(db: Db, userId: string) {
  const user = await db.user.findFirst({
    where: { id: userId, status: "CLOSED" },
    select: { id: true, name: true, email: true, githubLogin: true, role: true, extraRoles: true, routerKeys: { orderBy: { createdAt: "asc" }, select: { routerId: true, kind: true } } },
  });
  if (!user) return null;
  const [entry, submissions, excuses, tokens, voice] = await Promise.all([
    db.auditLog.findFirst({ where: { action: "user.closed", targetType: "user", targetId: userId }, orderBy: { createdAt: "desc" }, select: { createdAt: true, metadata: true, actor: { select: { name: true } } } }),
    db.submission.findMany({ where: { userId }, select: { id: true, itemId: true, status: true, submittedAt: true, version: { select: { title: true } }, item: { select: itemSelect } } }),
    // Not the reason. It was for the people who answered it.
    db.excuseRequest.findMany({ where: { userId }, select: { itemId: true, status: true, item: { select: itemSelect } } }),
    loadAllTokensOf(db, userId),
    loadVoiceOf(db, null, userId),
  ]);
  const were = closedMetadataSchema.safeParse(entry?.metadata).data;
  const [cohorts, sections] = were
    ? await Promise.all([
        db.cohort.findMany({ where: { id: { in: were.cohorts } }, orderBy: { name: "asc" }, select: { name: true } }),
        db.section.findMany({ where: { id: { in: were.sections } }, orderBy: { name: "asc" }, select: { name: true } }),
      ])
    : [[], []];

  // They are in no section now, so there's no due date to hold their work against.
  const now = new Date();
  const titleOf = await titlesFor(db, userId, excuses.map(({ itemId }) => itemId), now);
  const place = ({ week, position, semester }: { week: number; position: number; semester: Parameters<typeof semesterName>[0] }) => ({ week, position, cohort: semesterName(semester) });
  const work: KeptWork[] = [
    ...submissions.map(({ id, itemId, version, item, ...submission }) => ({ itemId, ...place(item), title: version.title, submissionId: id, submittedAt: submission.submittedAt, progress: progressOf({ submission, excuse: excuses.find((excuse) => excuse.itemId === itemId), due: null, now }) })),
    ...excuses
      .filter(({ itemId }) => !submissions.some((submission) => submission.itemId === itemId))
      .map(({ itemId, status, item }) => ({ itemId, ...place(item), title: titleOf(itemId) ?? "Homework", submissionId: null, submittedAt: null, progress: status === "DECLINED" ? ("not-excused" as const) : progressOf({ submission: undefined, excuse: { status }, due: null, now }) })),
  ].sort((a, b) => a.cohort.localeCompare(b.cohort, "en") || a.week - b.week || a.position - b.position);

  const { role, extraRoles, routerKeys, ...person } = user;
  return {
    ...person,
    roles: rolesOf({ role, extraRoles }),
    closed: entry && { at: entry.createdAt, by: entry.actor?.name.trim() || null },
    places: [...cohorts, ...sections].map(({ name }) => name),
    keys: routerKeys,
    work,
    tokens,
    voice,
  };
}

const itemSelect = { week: true, position: true, semester: { select: SEMESTER_NAME } } as const;

export type ClosedAccount = NonNullable<Awaited<ReturnType<typeof loadClosedAccount>>>;
